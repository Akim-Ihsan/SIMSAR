import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { DATA_DIR } from './db.ts';

const execFileAsync = promisify(execFile);

export interface UpdateCommitInfo {
  hash: string;
  message: string;
  author: string;
  date: string;
}

export interface UpdateStatusResult {
  appVersion: string;
  isGitRepo: boolean;
  repoDisplay: string;
  branch: string;
  currentCommit: string | null;
  currentMessage: string | null;
  currentDate: string | null;
  latestCommit: string | null;
  latestMessage: string | null;
  latestDate: string | null;
  behindCount: number;
  aheadCount: number;
  hasUpdate: boolean;
  dirtyFiles: string[];
  canAutoUpdate: boolean;
  isProduction: boolean;
  source: 'local-git' | 'github-api' | 'unavailable';
  commits: UpdateCommitInfo[];
  notice: string;
}

export interface UpdateStepResult {
  step: string;
  ok: boolean;
  durationMs: number;
  output: string;
}

export interface ApplyUpdateResult {
  ok: boolean;
  alreadyUpToDate?: boolean;
  previousCommit: string;
  newCommit: string;
  backupFile: string | null;
  restartScheduled: boolean;
  steps: UpdateStepResult[];
  message: string;
}

const APP_ROOT = process.cwd();
const SAFE_BRANCH_RE = /^[a-zA-Z0-9._/-]{1,80}$/;
const SAFE_OWNER_REPO_RE = /^[a-zA-Z0-9._-]{1,100}$/;

let updateInProgress = false;

function readAppVersion(): string {
  try {
    const pkgPath = path.resolve(APP_ROOT, 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function sanitizeRemoteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const u = new URL(trimmed);
      u.username = '';
      u.password = '';
      return u.toString();
    }
  } catch {
    // ignore URL parse error
  }
  return trimmed.replace(/\/\/[^@/]+@/, '//');
}

function parseGitHubOwnerRepo(rawUrl: string): { owner: string; repo: string } | null {
  const clean = rawUrl.trim();
  if (!clean) return null;
  // Support https://github.com/owner/repo(.git) and git@github.com:owner/repo(.git)
  const httpsMatch = clean.match(/^https:\/\/github\.com\/([^/\s]+)\/([^/\s?#]+?)(?:\.git)?\/?$/i);
  const sshMatch = clean.match(/^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  const match = httpsMatch || sshMatch;
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  if (!SAFE_OWNER_REPO_RE.test(owner) || !SAFE_OWNER_REPO_RE.test(repo)) return null;
  return { owner, repo };
}

function isPlaceholderRepoUrl(rawUrl: string): boolean {
  const clean = rawUrl.trim().toLowerCase();
  if (!clean) return true;
  return (
    clean.includes('github.com/organisasi/') ||
    clean.includes('github.com/username/') ||
    clean.includes('github.com:organisasi/') ||
    clean.includes('github.com:username/') ||
    clean.includes('/nama-repo')
  );
}

function safeBranch(raw: string | undefined, fallback = 'main'): string {
  const b = (raw || '').trim();
  if (!b || !SAFE_BRANCH_RE.test(b) || b.startsWith('-') || b.includes('..')) {
    return fallback;
  }
  return b;
}

async function runCmd(
  bin: string,
  args: string[],
  timeoutMs = 120_000,
  extraEnv?: Record<string, string>
): Promise<{ stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync(bin, args, {
      cwd: APP_ROOT,
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        ...(extraEnv || {}),
      },
    });
    return {
      stdout: String(result.stdout || '').trim(),
      stderr: String(result.stderr || '').trim(),
    };
  } catch (err) {
    const e = err as { message?: string; stdout?: string; stderr?: string };
    const detail = [String(e.stderr || '').trim(), String(e.stdout || '').trim()]
      .filter(Boolean)
      .join('\n')
      .slice(-900);
    throw new Error(detail || e.message || `Perintah ${bin} gagal.`);
  }
}

async function isInsideGitRepo(): Promise<boolean> {
  if (!fs.existsSync(path.resolve(APP_ROOT, '.git'))) return false;
  try {
    const { stdout } = await runCmd('git', ['rev-parse', '--is-inside-work-tree'], 5000);
    return stdout === 'true';
  } catch {
    return false;
  }
}

async function fetchGitHubBranchInfo(
  owner: string,
  repo: string,
  branch: string
): Promise<{ sha: string; message: string; author: string; date: string; commits: UpdateCommitInfo[] }> {
  const url = new URL(`https://api.github.com/repos/${owner}/${repo}/commits`);
  url.searchParams.set('sha', branch);
  url.searchParams.set('per_page', '8');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'SIMSAR-SMKN1Geger-Updater',
    };
    const token = process.env.GITHUB_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) {
      if (resp.status === 404) {
        throw new Error(
          'Repositori atau branch tidak ditemukan di GitHub. Pastikan URL repositori dan nama branch benar (misalnya main atau master). Jika repositori bersifat privat, tambahkan GITHUB_TOKEN di file .env server atau gunakan git clone di server internal.'
        );
      }
      if (resp.status === 403 || resp.status === 429) {
        throw new Error('Batas permintaan GitHub API tercapai sementara. Coba lagi beberapa menit.');
      }
      throw new Error(`GitHub API mengembalikan status ${resp.status}.`);
    }
    const data = (await resp.json()) as Array<{
      sha?: string;
      commit?: {
        message?: string;
        author?: { name?: string; date?: string };
      };
    }>;
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('Belum ada riwayat commit pada branch tersebut di GitHub.');
    }
    const commits: UpdateCommitInfo[] = data.slice(0, 8).map((c) => ({
      hash: String(c.sha || '').slice(0, 7),
      message: String(c.commit?.message || '').split('\n')[0].slice(0, 140),
      author: String(c.commit?.author?.name || '-').slice(0, 60),
      date: String(c.commit?.author?.date || ''),
    }));
    return {
      sha: commits[0].hash,
      message: commits[0].message,
      author: commits[0].author,
      date: commits[0].date,
      commits,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForUpdates(hintRepoUrl?: string, hintBranch?: string): Promise<UpdateStatusResult> {
  const appVersion = readAppVersion();
  const isProduction = process.env.NODE_ENV === 'production';
  const envRepo = process.env.GITHUB_REPO_URL?.trim();
  const envBranch = process.env.GITHUB_BRANCH?.trim();

  const gitOk = await isInsideGitRepo();

  if (gitOk) {
    let remoteUrl = '';
    try {
      const { stdout } = await runCmd('git', ['remote', 'get-url', 'origin'], 5000);
      remoteUrl = stdout;
    } catch {
      remoteUrl = '';
    }
    let currentBranch = 'main';
    try {
      const { stdout } = await runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 5000);
      currentBranch = safeBranch(envBranch || stdout, 'main');
    } catch {
      currentBranch = safeBranch(envBranch || hintBranch, 'main');
    }

    const headInfo = await runCmd('git', ['log', '-1', '--format=%h%x1f%s%x1f%cI'], 5000);
    const [currentCommit = '', currentMessage = '', currentDate = ''] = headInfo.stdout.split('\x1f');

    const statusOut = await runCmd('git', ['status', '--porcelain', '--untracked-files=no'], 5000);
    const dirtyFiles = statusOut.stdout
      ? statusOut.stdout.split('\n').map((line) => line.trim()).filter(Boolean)
      : [];

    if (!remoteUrl) {
      return {
        appVersion,
        isGitRepo: true,
        repoDisplay: '(remote origin belum diatur)',
        branch: currentBranch,
        currentCommit: currentCommit || null,
        currentMessage: currentMessage || null,
        currentDate: currentDate || null,
        latestCommit: null,
        latestMessage: null,
        latestDate: null,
        behindCount: 0,
        aheadCount: 0,
        hasUpdate: false,
        dirtyFiles,
        canAutoUpdate: false,
        isProduction,
        source: 'local-git',
        commits: [],
        notice: 'Repositori lokal terdeteksi, tetapi remote "origin" GitHub belum dihubungkan.',
      };
    }

    await runCmd('git', ['fetch', 'origin', currentBranch, '--quiet'], 30_000);

    const counts = await runCmd(
      'git',
      ['rev-list', '--left-right', '--count', `HEAD...origin/${currentBranch}`],
      5000
    );
    const [aheadStr = '0', behindStr = '0'] = counts.stdout.split(/\s+/);
    const aheadCount = Number.parseInt(aheadStr, 10) || 0;
    const behindCount = Number.parseInt(behindStr, 10) || 0;

    const latestInfo = await runCmd(
      'git',
      ['log', '-1', `origin/${currentBranch}`, '--format=%h%x1f%s%x1f%cI'],
      5000
    );
    const [latestCommit = '', latestMessage = '', latestDate = ''] = latestInfo.stdout.split('\x1f');

    let commits: UpdateCommitInfo[] = [];
    if (behindCount > 0) {
      const logOut = await runCmd(
        'git',
        ['log', '-n', '10', `HEAD..origin/${currentBranch}`, '--format=%h%x1f%s%x1f%an%x1f%cI'],
        5000
      );
      commits = logOut.stdout
        ? logOut.stdout
            .split('\n')
            .filter(Boolean)
            .map((line) => {
              const [hash = '', message = '', author = '', date = ''] = line.split('\x1f');
              return { hash, message, author, date };
            })
        : [];
    }

    return {
      appVersion,
      isGitRepo: true,
      repoDisplay: sanitizeRemoteUrl(remoteUrl),
      branch: currentBranch,
      currentCommit: currentCommit || null,
      currentMessage: currentMessage || null,
      currentDate: currentDate || null,
      latestCommit: latestCommit || null,
      latestMessage: latestMessage || null,
      latestDate: latestDate || null,
      behindCount,
      aheadCount,
      hasUpdate: behindCount > 0,
      dirtyFiles,
      canAutoUpdate: behindCount > 0 && dirtyFiles.length === 0,
      isProduction,
      source: 'local-git',
      commits,
      notice:
        dirtyFiles.length > 0
          ? `Terdapat ${dirtyFiles.length} file lokal yang diubah manual. Rapikan terlebih dahulu sebelum menjalankan update otomatis.`
          : behindCount > 0
            ? `Tersedia ${behindCount} pembaruan baru dari GitHub.`
            : 'Aplikasi sudah berada pada versi terbaru sesuai repositori GitHub.',
    };
  }

  // Fallback: read-only check against GitHub REST API (strictly validated owner/repo/branch)
  const targetUrl = envRepo || (hintRepoUrl || '').trim();
  const targetBranch = safeBranch(envBranch || hintBranch, 'main');
  const parsedRepo = isPlaceholderRepoUrl(targetUrl) ? null : parseGitHubOwnerRepo(targetUrl);

  if (!parsedRepo) {
    return {
      appVersion,
      isGitRepo: false,
      repoDisplay: '',
      branch: targetBranch,
      currentCommit: null,
      currentMessage: null,
      currentDate: null,
      latestCommit: null,
      latestMessage: null,
      latestDate: null,
      behindCount: 0,
      aheadCount: 0,
      hasUpdate: false,
      dirtyFiles: [],
      canAutoUpdate: false,
      isProduction,
      source: 'unavailable',
      commits: [],
      notice:
        'Masukkan URL repositori GitHub asli Anda (contoh: https://github.com/akun-anda/nama-repo.git) lalu klik Cek Pembaruan. Untuk tombol Update Langsung 1-klik, jalankan aplikasi dari hasil git clone di server internal sekolah.',
    };
  }

  const gh = await fetchGitHubBranchInfo(parsedRepo.owner, parsedRepo.repo, targetBranch);
  return {
    appVersion,
    isGitRepo: false,
    repoDisplay: `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}`,
    branch: targetBranch,
    currentCommit: null,
    currentMessage: null,
    currentDate: null,
    latestCommit: gh.sha,
    latestMessage: gh.message,
    latestDate: gh.date,
    behindCount: 0,
    aheadCount: 0,
    hasUpdate: false,
    dirtyFiles: [],
    canAutoUpdate: false,
    isProduction,
    source: 'github-api',
    commits: gh.commits,
    notice:
      'Commit terbaru berhasil dibaca dari GitHub API (mode baca). Untuk mengaktifkan tombol Update Langsung 1-klik, jalankan aplikasi dari hasil git clone pada server internal sekolah.',
  };
}

function backupDatabaseBeforeUpdate(): string | null {
  try {
    const dbFile = path.resolve(DATA_DIR, 'simsar-store.json');
    if (!fs.existsSync(dbFile)) return null;
    const backupDir = path.resolve(DATA_DIR, 'backups');
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupName = `pre-update-${stamp}.json`;
    const backupPath = path.resolve(backupDir, backupName);
    if (!backupPath.startsWith(backupDir + path.sep)) return null;
    fs.copyFileSync(dbFile, backupPath);
    return backupName;
  } catch {
    return null;
  }
}

export async function applyGitHubUpdate(): Promise<ApplyUpdateResult> {
  if (updateInProgress) {
    throw new Error('Proses pembaruan sedang berjalan. Mohon tunggu hingga selesai.');
  }
  const gitOk = await isInsideGitRepo();
  if (!gitOk) {
    throw new Error(
      'Update otomatis langsung hanya tersedia pada server yang dijalankan dari hasil git clone. Gunakan perintah git pull atau skrip update-simsar.sh di server internal sekolah.'
    );
  }

  updateInProgress = true;
  const steps: UpdateStepResult[] = [];
  let backupFile: string | null = null;

  const execStep = async (
    step: string,
    fn: () => Promise<string>
  ): Promise<boolean> => {
    const started = Date.now();
    try {
      const output = await fn();
      steps.push({
        step,
        ok: true,
        durationMs: Date.now() - started,
        output: output.slice(0, 1200),
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      steps.push({
        step,
        ok: false,
        durationMs: Date.now() - started,
        output: msg.slice(0, 1200),
      });
      return false;
    }
  };

  try {
    const envBranch = process.env.GITHUB_BRANCH?.trim();
    const { stdout: rawBranch } = await runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 5000);
    const branch = safeBranch(envBranch || rawBranch, 'main');
    const { stdout: previousCommit } = await runCmd('git', ['rev-parse', '--short', 'HEAD'], 5000);

    // Ensure working tree has no tracked local modifications
    const statusOut = await runCmd('git', ['status', '--porcelain', '--untracked-files=no'], 5000);
    if (statusOut.stdout.trim().length > 0) {
      throw new Error(
        'Terdapat perubahan lokal pada file aplikasi yang belum di-commit. Batalkan atau commit perubahan terlebih dahulu.'
      );
    }

    // Step 1: Fetch and verify whether there are new commits before backing up / rebuilding
    let behindCount = 0;
    const fetchOk = await execStep(`Periksa pembaruan di GitHub (origin/${branch})`, async () => {
      await runCmd('git', ['fetch', 'origin', branch, '--quiet'], 45_000);
      const counts = await runCmd(
        'git',
        ['rev-list', '--left-right', '--count', `HEAD...origin/${branch}`],
        5000
      );
      const [, behindStr = '0'] = counts.stdout.split(/\s+/);
      behindCount = Number.parseInt(behindStr, 10) || 0;
      return behindCount > 0
        ? `Ditemukan ${behindCount} commit baru di origin/${branch}.`
        : `Sudah sejajar dengan origin/${branch} (${previousCommit}).`;
    });
    if (!fetchOk) {
      return {
        ok: false,
        previousCommit,
        newCommit: previousCommit,
        backupFile: null,
        restartScheduled: false,
        steps,
        message: 'Gagal menghubungi GitHub. Periksa koneksi internet server lalu coba lagi.',
      };
    }

    if (behindCount === 0) {
      return {
        ok: true,
        alreadyUpToDate: true,
        previousCommit,
        newCommit: previousCommit,
        backupFile: null,
        restartScheduled: false,
        steps,
        message: `Aplikasi sudah berada pada versi terbaru (${previousCommit}). Tidak ada pembaruan baru di GitHub.`,
      };
    }

    // Step 2: Backup local database
    await execStep('Cadangkan database lokal', async () => {
      backupFile = backupDatabaseBeforeUpdate();
      return backupFile ? `Cadangan tersimpan: ${backupFile}` : 'Belum ada file database lokal.';
    });

    // Step 3: Fast-forward pull
    const pullOk = await execStep(`Ambil pembaruan (git pull origin ${branch})`, async () => {
      const { stdout, stderr } = await runCmd('git', ['pull', '--ff-only', 'origin', branch], 60_000);
      return [stdout, stderr].filter(Boolean).join('\n') || 'Sudah versi terbaru.';
    });
    if (!pullOk) {
      return {
        ok: false,
        previousCommit,
        newCommit: previousCommit,
        backupFile,
        restartScheduled: false,
        steps,
        message: 'Gagal menarik pembaruan dari GitHub. Kode lama tetap aman berjalan.',
      };
    }

    // Step 4: Install dependencies only when needed (and always include devDependencies for vite/esbuild)
    const installOk = await execStep('Periksa & pasang dependensi (npm)', async () => {
      const hasVite = fs.existsSync(path.resolve(APP_ROOT, 'node_modules', '.bin', 'vite'));
      const hasEsbuild = fs.existsSync(path.resolve(APP_ROOT, 'node_modules', '.bin', 'esbuild'));
      let depsChanged = true;
      try {
        const diff = await runCmd(
          'git',
          ['diff', '--name-only', previousCommit, 'HEAD', '--', 'package.json', 'package-lock.json'],
          5000
        );
        depsChanged = diff.stdout.trim().length > 0;
      } catch {
        depsChanged = true;
      }

      if (!depsChanged && hasVite && hasEsbuild) {
        return 'package.json tidak berubah dan dependensi build lengkap — langkah npm install dilewati.';
      }

      const { stdout, stderr } = await runCmd(
        'npm',
        ['install', '--include=dev', '--no-audit', '--no-fund'],
        180_000,
        { NODE_ENV: 'development', npm_config_omit: '' }
      );
      return [stdout, stderr].filter(Boolean).join('\n').slice(-900) || 'Dependensi terpasang.';
    });
    if (!installOk) {
      return {
        ok: false,
        previousCommit,
        newCommit: previousCommit,
        backupFile,
        restartScheduled: false,
        steps,
        message: 'Gagal memasang dependensi npm. Lihat rincian log di bawah untuk penyebab pastinya.',
      };
    }

    // Step 5: Build production assets & server bundle
    const buildOk = await execStep('Build aplikasi produksi (npm run build)', async () => {
      const { stdout, stderr } = await runCmd('npm', ['run', 'build'], 180_000, {
        NODE_ENV: 'production',
      });
      return [stdout, stderr].filter(Boolean).join('\n').slice(-900) || 'Build produksi selesai.';
    });
    if (!buildOk) {
      return {
        ok: false,
        previousCommit,
        newCommit: previousCommit,
        backupFile,
        restartScheduled: false,
        steps,
        message: 'Build aplikasi gagal. Periksa log error sebelum me-restart layanan.',
      };
    }

    const { stdout: newCommit } = await runCmd('git', ['rev-parse', '--short', 'HEAD'], 5000);
    const restartScheduled = process.env.NODE_ENV === 'production';

    return {
      ok: true,
      previousCommit,
      newCommit,
      backupFile,
      restartScheduled,
      steps,
      message: restartScheduled
        ? `Pembaruan selesai (${previousCommit} -> ${newCommit}). Layanan akan restart otomatis dalam 1–2 detik.`
        : `Pembaruan & build selesai (${previousCommit} -> ${newCommit}).`,
    };
  } finally {
    updateInProgress = false;
  }
}
