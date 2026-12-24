import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import { api, type ApplyUpdateResponse, type UpdateStatusResponse } from '../lib/api';
import { formatDateId, type BootstrapSnapshot, type UserAccount, type UserRole } from '../types/simsar';
import { BackupRestoreCard } from './BackupRestoreCard';

interface UsersViewProps {
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function UsersView({ snapshot, currentUser, onSnapshotUpdate, onNotify }: UsersViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [busy, setBusy] = useState(false);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });
      onSnapshotUpdate(res.snapshot);
      onNotify(`Akun ${email} berhasil dibuat.`, 'success');
      setShowAdd(false);
      setName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat akun.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(u: UserAccount) {
    setBusy(true);
    try {
      const res = await api.updateUser(u.id, { active: !u.active });
      onSnapshotUpdate(res.snapshot);
      onNotify(`Status ${u.name} diperbarui.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Manajemen Akses</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Pengguna &amp; Hak Akses
          </h1>
          <p className="mt-1 text-sm text-violet-100/85">
            Admin (akses penuh) · Operator (inventaris, verifikasi, BAST) · Pimpinan (lihat &amp; laporan).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Pengguna
        </button>
      </div>

      <div className="simsar-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="simsar-thead text-left text-xs font-semibold">
                <th className="py-3 px-4">Nama</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Dibuat</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {snapshot.users.map((u) => (
                <tr key={u.id} className="even:bg-[#f6f8fd]">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{u.name}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{u.email}</td>
                  <td className="py-2.5 px-4 text-xs uppercase font-semibold text-slate-700">
                    {u.role}
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    <span className={u.active ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                      {u.active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-500 tabular-nums">
                    {formatDateId(u.created_at)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {u.id !== currentUser.id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleActive(u)}
                        className="px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {u.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          onClick={() => setShowAdd(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 simsar-hero text-white flex items-center justify-between">
              <h2 className="font-display font-bold">Tambah Pengguna Baru</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-violet-100 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama</label>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kata Sandi (min. 8 karakter)</label>
                <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm">
                  <option value="operator">Operator (Kelola inventaris & BAST)</option>
                  <option value="pimpinan">Pimpinan (Lihat & Laporan)</option>
                  <option value="admin">Admin (Akses penuh)</option>
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer">
                  Batal
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#4F39B8] text-white text-xs font-semibold cursor-pointer">
                  Simpan Akun
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface DeploymentViewProps {
  snapshot: BootstrapSnapshot;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const AUDIT_COMMANDS = `hostnamectl
lscpu | grep -E 'Model name|CPU\\(s\\)|Thread|Core|Socket'
free -h
df -hT
cat /etc/os-release
nginx -v 2>&1
php -v | head -n 2
mariadb --version
composer --version
node -v
npm -v
systemctl is-active nginx
systemctl is-active php8.3-fpm
systemctl is-active mariadb
ip -br addr`;

const DEPLOY_CONFIG = `# /etc/systemd/system/simsar.service
[Unit]
Description=SIMSAR SMK Negeri 1 Geger
After=network.target

[Service]
Type=simple
WorkingDirectory=/var/www/simsar-app
ExecStart=/usr/bin/node /var/www/simsar-app/server.js
Restart=always
Environment=NODE_ENV=production
Environment=PORT=3000
EnvironmentFile=/var/www/simsar-app/.env
User=www-data
Group=www-data

[Install]
WantedBy=multi-user.target

# /etc/nginx/sites-available/simsar (reverse proxy port 3000)
server {
  listen 443 ssl;
  server_name simsar.smkn1geger.sch.id;
  client_max_body_size 10M;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}`;

const CHECKLIST_ITEMS = [
  ['Backup database dan uji pemulihan', 'Pastikan data dapat dipulihkan.'],
  ['Backup storage/app/public', 'Lindungi foto dan berkas dokumentasi.'],
  ['Verifikasi IP, DNS, NAT, HTTPS', 'Pastikan akses internal/eksternal (192.168.24.56).'],
  ['Audit UFW dan firewall Proxmox', 'Pastikan port 80/443/22 sesuai kebutuhan.'],
  ['Audit akun dan role', 'Pastikan hak akses Admin/Operator/Pimpinan benar.'],
  ['Audit migration & SHOW CREATE TABLE', 'Dapatkan DDL dan constraint aktual.'],
  ['Uji reset pada nonproduksi', 'Hindari penghapusan data operasional.'],
  ['Validasi tabel inventaris_unit / barcode', 'Jaga konsistensi transaksi/verifikasi.'],
  ['Uji cetak dan pemindaian Code 128', 'Pastikan barcode terbaca dan unik.'],
];

interface GitDeployPrefs {
  repoUrl: string;
  branch: string;
  appDir: string;
  runner: 'systemd' | 'pm2';
  serviceName: string;
}

const DEFAULT_GIT_PREFS: GitDeployPrefs = {
  repoUrl: 'https://github.com/Akim-Ihsan/SIMSAR.git',
  branch: 'main',
  appDir: '/var/www/simsar-app',
  runner: 'systemd',
  serviceName: 'simsar',
};

const GIT_PREFS_KEY = 'simsar_git_deploy_prefs_v1';

function stripPlaceholderRepo(raw: string): string {
  const trimmed = raw.trim();
  if (/github\.com[:/]organisasi\//i.test(trimmed)) return '';
  return trimmed;
}

function sanitizeShellToken(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._/:@-]/g, '');
  return cleaned || fallback;
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/x-shellscript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function DeploymentView({ snapshot, onSnapshotUpdate, onNotify }: DeploymentViewProps) {
  const [checked, setChecked] = useState<number[]>([]);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatusResponse | null>(null);
  const [updateResult, setUpdateResult] = useState<ApplyUpdateResponse | null>(null);
  const [updateError, setUpdateError] = useState('');
  const [waitingRestart, setWaitingRestart] = useState(false);
  const [gitPrefs, setGitPrefs] = useState<GitDeployPrefs>(() => {
    try {
      const saved = window.localStorage.getItem(GIT_PREFS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<GitDeployPrefs>;
        return {
          repoUrl: typeof parsed.repoUrl === 'string' ? stripPlaceholderRepo(parsed.repoUrl) : DEFAULT_GIT_PREFS.repoUrl,
          branch: typeof parsed.branch === 'string' ? parsed.branch : DEFAULT_GIT_PREFS.branch,
          appDir: typeof parsed.appDir === 'string' ? parsed.appDir : DEFAULT_GIT_PREFS.appDir,
          runner: parsed.runner === 'pm2' ? 'pm2' : 'systemd',
          serviceName: typeof parsed.serviceName === 'string' ? parsed.serviceName : DEFAULT_GIT_PREFS.serviceName,
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_GIT_PREFS;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(GIT_PREFS_KEY, JSON.stringify(gitPrefs));
    } catch {
      // ignore storage errors
    }
  }, [gitPrefs]);

  // Auto-check GitHub update status when admin opens Deployment & Backup
  useEffect(() => {
    let active = true;
    setCheckingUpdate(true);
    api
      .checkUpdates({
        repoUrl: gitPrefs.repoUrl.trim(),
        branch: gitPrefs.branch.trim() || 'main',
      })
      .then((status) => {
        if (!active) return;
        setUpdateStatus(status);
        if (status.isGitRepo && status.repoDisplay && !status.repoDisplay.startsWith('(')) {
          setGitPrefs((prev) => ({
            ...prev,
            repoUrl: status.repoDisplay,
            branch: status.branch || prev.branch,
          }));
        }
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Gagal memeriksa pembaruan dari GitHub.';
        setUpdateError(msg);
      })
      .finally(() => {
        if (active) setCheckingUpdate(false);
      });
    return () => {
      active = false;
    };
    // Run once on mount; manual checks use handleCheckUpdates()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const safeRepo = sanitizeShellToken(gitPrefs.repoUrl, 'https://github.com/Akim-Ihsan/SIMSAR.git');
  const safeBranch = sanitizeShellToken(gitPrefs.branch, 'main');
  const safeDir = sanitizeShellToken(gitPrefs.appDir, '/var/www/simsar-app');
  const safeService = sanitizeShellToken(gitPrefs.serviceName, 'simsar');

  const cloneCommands = useMemo(
    () =>
      `# 1. Masuk ke folder induk web dan clone dari GitHub
sudo mkdir -p ${safeDir}
sudo chown "$USER":"$USER" ${safeDir}
git clone -b ${safeBranch} ${safeRepo} ${safeDir}

# 2. Pasang dependensi, buat file .env, dan build produksi
cd ${safeDir}
cp .env.example .env
# Edit .env (atur SESSION_SECRET, SIMSAR_DATA_DIR, dan GEMINI_API_KEY bila dipakai)
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build`,
    [safeRepo, safeBranch, safeDir]
  );

  const updateCommands = useMemo(() => {
    const restartCmd =
      gitPrefs.runner === 'pm2'
        ? `pm2 restart ${safeService} --update-env && pm2 save`
        : `sudo systemctl restart ${safeService} && sudo systemctl status ${safeService} --no-pager -l`;
    return `cd ${safeDir}
git fetch origin ${safeBranch}
git pull --ff-only origin ${safeBranch}
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build
${restartCmd}`;
  }, [safeDir, safeBranch, safeService, gitPrefs.runner]);

  const autoScript = useMemo(() => {
    const restartBlock =
      gitPrefs.runner === 'pm2'
        ? `pm2 restart "${safeService}" --update-env\npm2 save`
        : `sudo systemctl restart "${safeService}"\nsudo systemctl is-active --quiet "${safeService}"`;
    const logsHint =
      gitPrefs.runner === 'pm2'
        ? `pm2 logs "${safeService}" --lines 30`
        : `sudo journalctl -u "${safeService}" -n 30 --no-pager`;
    return `#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${safeDir}"
BRANCH="${safeBranch}"
BACKUP_DIR="\${HOME}/simsar-backups"
STAMP="$(date +%Y%m%d-%H%M%S)"

echo "==> [1/5] Cadangkan folder data lokal..."
mkdir -p "\$BACKUP_DIR"
if [ -d "\$APP_DIR/data" ]; then
  tar -czf "\$BACKUP_DIR/data-\${STAMP}.tar.gz" -C "\$APP_DIR" data
fi

echo "==> [2/5] Tarik pembaruan terbaru dari GitHub (\$BRANCH)..."
cd "\$APP_DIR"
git fetch origin "\$BRANCH"
git pull --ff-only origin "\$BRANCH"

echo "==> [3/5] Pasang dependensi & build aplikasi..."
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build

echo "==> [4/5] Restart layanan ${gitPrefs.runner} (${safeService})..."
${restartBlock}

echo "==> [5/5] Cek kesehatan server lokal..."
sleep 2
if curl -fsS http://127.0.0.1:3000/api/auth/status >/dev/null; then
  echo "OK: SIMSAR berhasil diperbarui dan berjalan normal."
else
  echo "PERINGATAN: Layanan belum merespons. Cek log: ${logsHint}" >&2
  exit 1
fi
`;
  }, [safeDir, safeBranch, safeService, gitPrefs.runner]);

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} disalin.`, 'success');
    } catch {
      onNotify('Gagal menyalin otomatis. Blok teks untuk menyalin manual.', 'error');
    }
  }

  async function handleCheckUpdates() {
    setCheckingUpdate(true);
    setUpdateError('');
    setUpdateResult(null);
    try {
      const status = await api.checkUpdates({
        repoUrl: gitPrefs.repoUrl.trim(),
        branch: gitPrefs.branch.trim() || 'main',
      });
      setUpdateStatus(status);
      if (status.hasUpdate) {
        onNotify(`Tersedia ${status.behindCount} pembaruan baru di GitHub.`, 'success');
      } else if (status.source === 'github-api') {
        onNotify('Commit terbaru berhasil dibaca dari GitHub.', 'success');
      } else if (status.source === 'unavailable') {
        onNotify('Isi URL repositori GitHub Anda terlebih dahulu.', 'error');
      } else {
        onNotify(status.notice, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memeriksa pembaruan dari GitHub.';
      setUpdateError(msg);
      onNotify(msg, 'error');
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function pollServerRestartAndReload() {
    setWaitingRestart(true);
    // Give the running process a moment to exit before polling
    await new Promise((r) => setTimeout(r, 1800));
    for (let attempt = 0; attempt < 25; attempt++) {
      try {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        if (res.ok) {
          window.location.reload();
          return;
        }
      } catch {
        // Server is restarting; keep polling
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    setWaitingRestart(false);
    onNotify('Server sedang dimulai ulang. Klik "Muat Ulang Halaman" beberapa saat lagi.', 'success');
  }

  async function handleApplyUpdate() {
    setApplyingUpdate(true);
    setUpdateError('');
    setUpdateResult(null);
    try {
      const res = await api.applyUpdate();
      setUpdateResult(res);
      if (res.ok) {
        onNotify(res.message, 'success');
        if (res.restartScheduled) {
          void pollServerRestartAndReload();
        } else {
          void handleCheckUpdates();
        }
      } else {
        setUpdateError(res.message);
        onNotify(res.message, 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan pembaruan.';
      setUpdateError(msg);
      onNotify(msg, 'error');
    } finally {
      setApplyingUpdate(false);
    }
  }

  async function handleDownloadSql() {
    try {
      await api.downloadSchemaSql();
      onNotify('File skema MariaDB (.sql) berhasil diunduh.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh SQL.', 'error');
    }
  }

  async function handleDownloadBackup() {
    try {
      await api.downloadBackupJson();
      onNotify('Backup JSON berhasil diunduh.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh backup.', 'error');
    }
  }

  async function handleLoadSample() {
    setBusy(true);
    try {
      const res = await api.loadSampleData();
      onSnapshotUpdate(res.snapshot);
      onNotify(`${res.createdCount} data contoh uji coba dimuat.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat contoh.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.resetData(confirmPhrase);
      onSnapshotUpdate(res.snapshot);
      setConfirmPhrase('');
      onNotify(
        `Reset selesai: ${res.summary.deletedInventaris} inventaris, ${res.summary.deletedUnits} unit, ${res.summary.deletedBast} BAST dihapus. Master data, pengguna, dan nomor urut barcode tetap aman.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal reset data.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function copyCommands() {
    try {
      await navigator.clipboard.writeText(AUDIT_COMMANDS);
      onNotify('Perintah audit server disalin.', 'success');
    } catch {
      onNotify('Gagal menyalin otomatis. Blok teks untuk menyalin manual.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white">
        <div className="text-xs font-medium text-violet-200/90">Infrastruktur &amp; Pemeliharaan</div>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
          Deployment &amp; Backup Server
        </h1>
        <p className="mt-1 text-sm text-violet-100/85">
          Panduan siap pasang pada VM internal Proxmox VE (Ubuntu Server 24.04.4 LTS · Nginx 1.24 · Node 22 / MariaDB 10.11).
        </p>
      </div>

      {/* Spec + Downloads */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 simsar-card overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10">
            <h2 className="text-sm font-bold text-[#1e1145]">Ekspor Skema &amp; Cadangan</h2>
          </div>
          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <p className="text-xs text-slate-700 leading-relaxed">
              Unduh skema <strong>MariaDB 10.11 (13 tabel)</strong> yang sudah dilengkapi tabel{' '}
              <span className="font-mono font-semibold text-[#5b21b6]">inventaris_unit</span> dan{' '}
              <span className="font-mono font-semibold text-[#5b21b6]">barcode_sequences</span> untuk format Code 128 yang tidak
              pernah menggunakan ulang nomor.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => void handleDownloadSql()}
                className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#5b21b6] to-[#7c3aed] hover:from-[#4c1d95] hover:to-[#6d28d9] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                Unduh Skema MariaDB (.sql)
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadBackup()}
                className="h-9 px-4 rounded-xl border border-slate-300 bg-[#f6f8fd] hover:bg-slate-200/70 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Backup Data (.json)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLoadSample()}
                className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
              >
                Muat 6 Data Uji Coba
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 simsar-hero text-white rounded-2xl p-5">
          <h2 className="text-sm font-bold text-white mb-3">Ringkasan Target VM</h2>
          <dl className="space-y-2 text-xs">
            {[
              ['Hostname', 'SimsarReborn'],
              ['Domain / URL', 'simsar.smkn1geger.sch.id'],
              ['IP LAN', '192.168.24.56 / 24'],
              ['Spesifikasi', '4 vCPU · 4 GB RAM · 100 GB'],
              ['Data aktif saat ini', `${snapshot.inventaris.length} jenis · ${snapshot.inventaris_unit.length} barcode unit`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-white/15 pb-1.5">
                <dt className="text-violet-200/85">{k}</dt>
                <dd className="font-mono font-medium text-white text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Restore Backup Card */}
      <BackupRestoreCard onSnapshotUpdate={onSnapshotUpdate} onNotify={onNotify} />

      {/* Checklist */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Checklist Sebelum Operasional Penuh
          </h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {checked.length}/{CHECKLIST_ITEMS.length} selesai
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {CHECKLIST_ITEMS.map(([title, desc], idx) => {
            const isChecked = checked.includes(idx);
            return (
              <label key={title} className="py-2.5 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() =>
                    setChecked((prev) =>
                      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                    )
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#4F39B8]"
                />
                <div className="text-xs">
                  <div className={`font-medium ${isChecked ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                    {idx + 1}. {title}
                  </div>
                  <div className="text-slate-500">{desc}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Audit commands */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Perintah Audit Server (Read-Only)</h2>
          <button
            type="button"
            onClick={() => void copyCommands()}
            className="px-3 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            Salin
          </button>
        </div>
        <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
          {AUDIT_COMMANDS}
        </pre>
      </div>

      {/* GitHub Pull & Auto-Build Guide */}
      <div className="simsar-card overflow-hidden">
        <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#1e1145]">
            <GitBranch className="w-4 h-4 text-[#5b21b6] shrink-0" />
            <h2 className="text-sm font-bold">Panduan Update Aplikasi via GitHub</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              downloadTextFile('update-simsar.sh', autoScript);
              onNotify('Skrip update-simsar.sh berhasil diunduh.', 'success');
            }}
            className="h-8 px-3 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh update-simsar.sh
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Live Check & Apply Update Panel */}
          <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-[#f5f3ff] via-white to-[#eef2ff] p-4 space-y-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-[#1e1145]">
                  Cek &amp; Update Langsung dari GitHub
                </div>
                {updateStatus?.isGitRepo && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      updateStatus.hasUpdate
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {updateStatus.hasUpdate
                      ? `${updateStatus.behindCount} Pembaruan Baru`
                      : 'Versi Terbaru'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Cukup klik <strong>Update dari GitHub</strong> — sistem otomatis mencadangkan database, menarik kode terbaru, membangun ulang, dan me-restart server hingga halaman siap kembali.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <div className="md:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  URL Repositori GitHub
                </label>
                <input
                  type="text"
                  value={gitPrefs.repoUrl}
                  onChange={(e) => {
                    setUpdateError('');
                    setGitPrefs((p) => ({ ...p, repoUrl: e.target.value }));
                  }}
                  placeholder="https://github.com/Akim-Ihsan/SIMSAR.git"
                  className="w-full h-9 px-3 rounded-lg border border-indigo-200 bg-white focus:border-[#5b21b6] focus:outline-none font-mono text-xs text-slate-900"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Branch
                </label>
                <input
                  type="text"
                  value={gitPrefs.branch}
                  onChange={(e) => {
                    setUpdateError('');
                    setGitPrefs((p) => ({ ...p, branch: e.target.value }));
                  }}
                  placeholder="main"
                  className="w-full h-9 px-3 rounded-lg border border-indigo-200 bg-white focus:border-[#5b21b6] focus:outline-none font-mono text-xs text-slate-900"
                />
              </div>
              <div className="md:col-span-5 flex flex-wrap sm:flex-nowrap gap-2">
                <button
                  type="button"
                  disabled={checkingUpdate || applyingUpdate || waitingRestart}
                  onClick={() => void handleCheckUpdates()}
                  className="flex-1 h-9 px-3.5 rounded-xl border border-indigo-300 bg-white hover:bg-indigo-50 disabled:opacity-55 text-[#4c1d95] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {checkingUpdate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Cek Pembaruan
                </button>
                <button
                  type="button"
                  disabled={
                    checkingUpdate ||
                    applyingUpdate ||
                    waitingRestart ||
                    (updateStatus !== null && !updateStatus.isGitRepo) ||
                    (updateStatus !== null && updateStatus.dirtyFiles.length > 0)
                  }
                  onClick={() => void handleApplyUpdate()}
                  className="flex-1 h-9 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                >
                  {applyingUpdate || waitingRestart ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  {waitingRestart
                    ? 'Restarting...'
                    : applyingUpdate
                      ? 'Mengupdate...'
                      : 'Update dari GitHub'}
                </button>
              </div>
            </div>

            {updateError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{updateError}</span>
              </div>
            )}

            {updateStatus && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-lg bg-white border border-slate-200 p-3">
                    <div className="text-[11px] font-semibold text-slate-500">Status Koneksi</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {updateStatus.source === 'local-git'
                        ? 'Git Server Aktif'
                        : updateStatus.source === 'github-api'
                          ? 'Mode Baca GitHub API'
                          : 'Belum Terhubung Git'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                      {updateStatus.repoDisplay || `v${updateStatus.appVersion}`}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-3">
                    <div className="text-[11px] font-semibold text-slate-500">Commit Terpasang</div>
                    <div className="font-mono font-bold text-[#461b8d] mt-0.5">
                      {updateStatus.currentCommit || `v${updateStatus.appVersion}`}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                      {updateStatus.currentMessage || 'Tidak ada riwayat git lokal'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-3">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Terbaru di GitHub ({updateStatus.branch})
                    </div>
                    <div className="font-mono font-bold text-emerald-700 mt-0.5">
                      {updateStatus.latestCommit || '-'}
                      {updateStatus.hasUpdate ? ` (+${updateStatus.behindCount} baru)` : ''}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                      {updateStatus.latestMessage || 'Belum diperiksa'}
                    </div>
                  </div>
                </div>

                <div
                  className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                    updateStatus.hasUpdate
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : updateStatus.dirtyFiles.length > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : updateStatus.source === 'unavailable'
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  {updateStatus.source === 'unavailable' || updateStatus.dirtyFiles.length > 0 ? (
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{updateStatus.notice}</span>
                </div>

                {updateStatus.commits.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                      {updateStatus.hasUpdate ? 'Daftar Pembaruan yang Akan Ditarik' : 'Riwayat Commit Terbaru di GitHub'}
                    </div>
                    <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                      {updateStatus.commits.map((c) => (
                        <div key={c.hash + c.message} className="px-3.5 py-2 text-xs flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-[#5b21b6] mr-2">{c.hash}</span>
                            <span className="text-slate-800">{c.message}</span>
                            <div className="text-[11px] text-slate-500 mt-0.5">{c.author}</div>
                          </div>
                          <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums shrink-0">
                            {c.date ? formatDateId(c.date) : '-'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              </div>
            )}

            {updateResult && (
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div
                  className={`px-3.5 py-2 text-xs font-bold ${
                    updateResult.ok ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                  }`}
                >
                  {updateResult.message}
                </div>
                <div className="divide-y divide-slate-100">
                  {updateResult.steps.map((s) => (
                    <div key={s.step} className="px-3.5 py-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          {s.ok ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          )}
                          {s.step}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {(s.durationMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                      {s.output && (
                        <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 rounded-lg p-2 overflow-x-auto max-h-28">
                          {s.output}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
                {updateResult.ok && updateResult.restartScheduled && (
                  <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-700 inline-flex items-center gap-1.5">
                      {waitingRestart && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5b21b6]" />}
                      {waitingRestart
                        ? 'Menunggu server selesai restart, halaman akan dimuat ulang otomatis...'
                        : 'Tunggu beberapa detik hingga layanan aktif kembali, lalu muat ulang halaman.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="h-8 px-3 rounded-lg bg-[#5b21b6] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Muat Ulang Halaman
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Sesuaikan informasi server internal sekolah di bawah ini agar perintah <span className="font-mono">git clone</span>, <span className="font-mono">git pull</span>, dan skrip <span className="font-mono">update-simsar.sh</span> mengikuti folder serta layanan di VM Ubuntu (Proxmox). Preferensi ini hanya disimpan lokal di browser Anda (tanpa menyimpan token/kata sandi).
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Direktori di Server
              </label>
              <input
                type="text"
                value={gitPrefs.appDir}
                onChange={(e) => setGitPrefs((p) => ({ ...p, appDir: e.target.value }))}
                placeholder="/var/www/simsar-app"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Manajer Layanan
              </label>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#e6eaf6] h-9">
                {(['systemd', 'pm2'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setGitPrefs((p) => ({ ...p, runner: mode }))}
                    className={`flex-1 h-full rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      gitPrefs.runner === mode
                        ? 'bg-[#5b21b6] text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white/60'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Nama Service / Proses
              </label>
              <input
                type="text"
                value={gitPrefs.serviceName}
                onChange={(e) => setGitPrefs((p) => ({ ...p, serviceName: e.target.value }))}
                placeholder="simsar"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="space-y-4">
            {/* Step 1: Update routine */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#5b21b6]" />
                  Perintah Update Rutin (<span className="font-mono">git pull</span> &amp; build)
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(updateCommands, 'Perintah update rutin')}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Salin
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-[#170b33] text-violet-50 text-xs font-mono overflow-x-auto leading-relaxed">
                {updateCommands}
              </pre>
            </div>

            {/* Step 2: Initial Clone */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  Setup Awal (Clone Pertama Kali ke Server Internal)
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(cloneCommands, 'Perintah setup awal')}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Salin
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                {cloneCommands}
              </pre>
            </div>

            {/* Step 3: Automated script */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  Skrip Otomatis <span className="font-mono">update-simsar.sh</span> (dengan backup data otomatis)
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(autoScript, 'Skrip update-simsar.sh')}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Salin
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-900 text-emerald-100 text-xs font-mono overflow-x-auto leading-relaxed max-h-72">
                {autoScript}
              </pre>
              <p className="text-[11px] text-slate-500">
                Setelah diunggah ke server, beri izin eksekusi sekali dengan{' '}
                <span className="font-mono font-semibold text-slate-700">chmod +x update-simsar.sh</span> lalu
                jalankan <span className="font-mono font-semibold text-slate-700">./update-simsar.sh</span> setiap
                kali ada pembaruan baru di GitHub.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Ubuntu Deployment Config */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Konfigurasi Service &amp; Nginx (Ubuntu 24.04)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jalankan <span className="font-mono">npm run build</span> lalu aktifkan service. Atur{' '}
              <span className="font-mono">SIMSAR_DATA_DIR</span>,{' '}
              <span className="font-mono">SESSION_SECRET</span>, dan variabel opsional lainnya di{' '}
              <span className="font-mono">.env</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(DEPLOY_CONFIG);
                onNotify('Konfigurasi deployment disalin.', 'success');
              } catch {
                onNotify('Gagal menyalin otomatis. Blok teks untuk menyalin manual.', 'error');
              }
            }}
            className="px-3 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Copy className="w-3 h-3" />
            Salin
          </button>
        </div>
        <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
          {DEPLOY_CONFIG}
        </pre>
      </div>

      {/* Danger Zone: Reset Data Pengujian */}
      <div className="simsar-card border-rose-300 overflow-hidden">
        <div className="px-5 py-3 bg-rose-100/90 border-b border-rose-200 flex items-center gap-2 text-rose-900">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <h2 className="text-sm font-bold">Reset Data Pengujian</h2>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-xs text-slate-700 leading-relaxed">
            Menghapus seluruh data <strong>inventaris, unit barcode, foto, verifikasi, BAST, dan riwayat</strong>.
            Data master (Ruangan, Kategori, Sumber Dana, Kepemilikan), akun pengguna, dan urutan nomor barcode
            <strong> tetap dipertahankan</strong> sesuai aturan nomor tidak boleh digunakan ulang.
          </p>
          <form onSubmit={handleReset} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <input
              type="text"
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              placeholder='Ketik "HAPUS DATA UJI" untuk konfirmasi'
              className="flex-1 max-w-sm h-9 px-3 rounded-xl border border-rose-300 bg-rose-50/40 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-rose-200"
            />
            <button
              type="submit"
              disabled={busy || confirmPhrase !== 'HAPUS DATA UJI'}
              className="h-9 px-4 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Hapus Data Pengujian
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
