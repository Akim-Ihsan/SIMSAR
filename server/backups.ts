import fs from 'fs';
import path from 'path';
import {
  BACKUP_DIR,
  DB_FILE,
  getDb,
  persistDb,
  type SimsarDatabase,
} from './db.ts';
import { DEFAULT_SCHOOL_PROFILE } from '../src/types/simsar.ts';

export interface BackupSummaryCounts {
  users: number;
  ruangan: number;
  kategori: number;
  sumber_dana: number;
  kepemilikan: number;
  inventaris: number;
  inventaris_unit: number;
  berita_acara: number;
  inventaris_riwayat: number;
}

export interface BackupFileInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  valid: boolean;
  counts: BackupSummaryCounts | null;
}

const SAFE_BACKUP_NAME_RE = /^[a-zA-Z0-9._-]{3,140}\.json$/;

const REQUIRED_ARRAYS: Array<keyof SimsarDatabase> = [
  'ruangan',
  'kategori',
  'sumber_dana',
  'kepemilikan',
  'inventaris',
  'inventaris_unit',
  'inventaris_foto',
  'inventaris_verifikasi',
  'berita_acara',
  'berita_acara_detail',
  'inventaris_riwayat',
  'barcode_sequences',
];

function ensureBackupDir(): void {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

export function resolveSafeBackupPath(filename: string): string | null {
  const trimmed = filename.trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    !SAFE_BACKUP_NAME_RE.test(trimmed)
  ) {
    return null;
  }
  const base = path.basename(trimmed);
  const resolved = path.resolve(BACKUP_DIR, base);
  if (!resolved.startsWith(BACKUP_DIR + path.sep)) return null;
  return resolved;
}

function summarizeRawDb(raw: unknown): BackupSummaryCounts | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.inventaris) || !Array.isArray(obj.ruangan)) return null;
  const len = (key: string) => (Array.isArray(obj[key]) ? (obj[key] as unknown[]).length : 0);
  return {
    users: len('users'),
    ruangan: len('ruangan'),
    kategori: len('kategori'),
    sumber_dana: len('sumber_dana'),
    kepemilikan: len('kepemilikan'),
    inventaris: len('inventaris'),
    inventaris_unit: len('inventaris_unit'),
    berita_acara: len('berita_acara'),
    inventaris_riwayat: len('inventaris_riwayat'),
  };
}

export function listBackups(): BackupFileInfo[] {
  ensureBackupDir();
  const entries = fs.readdirSync(BACKUP_DIR);
  const items: BackupFileInfo[] = [];

  for (const name of entries) {
    const filePath = resolveSafeBackupPath(name);
    if (!filePath) continue;
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      let counts: BackupSummaryCounts | null = null;
      let valid = false;
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
        counts = summarizeRawDb(parsed);
        valid = counts !== null;
      } catch {
        valid = false;
      }
      items.push({
        filename: name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        valid,
        counts,
      });
    } catch {
      // skip unreadable entries
    }
  }

  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createSafetyBackup(prefix = 'pre-restore'): string | null {
  ensureBackupDir();
  if (!fs.existsSync(DB_FILE)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'backup';
  const filename = `${safePrefix}-${stamp}.json`;
  const target = resolveSafeBackupPath(filename);
  if (!target) return null;
  fs.copyFileSync(DB_FILE, target);
  return filename;
}

export function deleteBackupFile(filename: string): boolean {
  const target = resolveSafeBackupPath(filename);
  if (!target || !fs.existsSync(target)) return false;
  fs.unlinkSync(target);
  return true;
}

function normalizeRestoredDb(raw: unknown): { db: SimsarDatabase; counts: BackupSummaryCounts; keptCurrentUsers: boolean } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Format file backup JSON tidak valid.');
  }
  const obj = raw as Record<string, unknown>;
  const currentDb = getDb();

  // Check mandatory core arrays
  for (const key of REQUIRED_ARRAYS) {
    if (obj[key] !== undefined && !Array.isArray(obj[key])) {
      throw new Error(`Struktur backup tidak valid pada bagian "${key}".`);
    }
  }
  if (!Array.isArray(obj.ruangan) || !Array.isArray(obj.kategori) || !Array.isArray(obj.inventaris)) {
    throw new Error('File JSON bukan cadangan database SIMSAR yang lengkap (ruangan/kategori/inventaris tidak ditemukan).');
  }

  // Keep existing accounts if backup lacks active admin accounts so admin is never locked out
  const incomingUsers = Array.isArray(obj.users) ? (obj.users as SimsarDatabase['users']) : [];
  const hasActiveAdmin = incomingUsers.some(
    (u) =>
      u &&
      typeof u === 'object' &&
      u.role === 'admin' &&
      u.active === true &&
      typeof u.password_hash === 'string' &&
      u.password_hash.length > 0
  );
  const keptCurrentUsers = !hasActiveAdmin;
  const users = keptCurrentUsers ? currentDb.users : incomingUsers;

  const incomingMeta =
    obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta)
      ? (obj.meta as Partial<SimsarDatabase['meta']>)
      : {};

  const computeMaxId = (arr: unknown[]) =>
    arr.reduce<number>((max, item) => {
      const id =
        item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'number'
          ? (item as { id: number }).id
          : 0;
      return Math.max(max, id);
    }, 0);

  const nextIds: Record<string, number> = {
    ...(currentDb.meta?.nextIds || {}),
    ...((incomingMeta.nextIds as Record<string, number>) || {}),
  };

  const tablesForId: Array<[string, unknown[]]> = [
    ['users', users],
    ['ruangan', (obj.ruangan as unknown[]) || []],
    ['kategori', (obj.kategori as unknown[]) || []],
    ['sumber_dana', (obj.sumber_dana as unknown[]) || []],
    ['kepemilikan', (obj.kepemilikan as unknown[]) || []],
    ['inventaris', (obj.inventaris as unknown[]) || []],
    ['inventaris_unit', (obj.inventaris_unit as unknown[]) || []],
    ['inventaris_foto', (obj.inventaris_foto as unknown[]) || []],
    ['inventaris_verifikasi', (obj.inventaris_verifikasi as unknown[]) || []],
    ['berita_acara', (obj.berita_acara as unknown[]) || []],
    ['berita_acara_detail', (obj.berita_acara_detail as unknown[]) || []],
    ['inventaris_riwayat', (obj.inventaris_riwayat as unknown[]) || []],
  ];
  for (const [key, arr] of tablesForId) {
    nextIds[key] = Math.max(Number(nextIds[key]) || 1, computeMaxId(arr) + 1);
  }

  const incomingProfile =
    obj.school_profile && typeof obj.school_profile === 'object' && !Array.isArray(obj.school_profile)
      ? (obj.school_profile as Partial<SimsarDatabase['school_profile']>)
      : currentDb.school_profile || {};

  const nextDb: SimsarDatabase = {
    meta: {
      version: Number(incomingMeta.version) || 1,
      nextIds,
      inventaris_seq_year:
        incomingMeta.inventaris_seq_year && typeof incomingMeta.inventaris_seq_year === 'object'
          ? (incomingMeta.inventaris_seq_year as Record<string, number>)
          : {},
    },
    users,
    ruangan: (obj.ruangan as SimsarDatabase['ruangan']) || [],
    kategori: (obj.kategori as SimsarDatabase['kategori']) || [],
    sumber_dana: (obj.sumber_dana as SimsarDatabase['sumber_dana']) || [],
    kepemilikan: (obj.kepemilikan as SimsarDatabase['kepemilikan']) || [],
    inventaris: (obj.inventaris as SimsarDatabase['inventaris']) || [],
    inventaris_unit: (obj.inventaris_unit as SimsarDatabase['inventaris_unit']) || [],
    inventaris_foto: (obj.inventaris_foto as SimsarDatabase['inventaris_foto']) || [],
    inventaris_verifikasi: (obj.inventaris_verifikasi as SimsarDatabase['inventaris_verifikasi']) || [],
    berita_acara: (obj.berita_acara as SimsarDatabase['berita_acara']) || [],
    berita_acara_detail: (obj.berita_acara_detail as SimsarDatabase['berita_acara_detail']) || [],
    inventaris_riwayat: (obj.inventaris_riwayat as SimsarDatabase['inventaris_riwayat']) || [],
    barcode_sequences: (obj.barcode_sequences as SimsarDatabase['barcode_sequences']) || [],
    school_profile: {
      ...DEFAULT_SCHOOL_PROFILE,
      ...incomingProfile,
    },
  };

  return {
    db: nextDb,
    keptCurrentUsers,
    counts: {
      users: nextDb.users.length,
      ruangan: nextDb.ruangan.length,
      kategori: nextDb.kategori.length,
      sumber_dana: nextDb.sumber_dana.length,
      kepemilikan: nextDb.kepemilikan.length,
      inventaris: nextDb.inventaris.length,
      inventaris_unit: nextDb.inventaris_unit.length,
      berita_acara: nextDb.berita_acara.length,
      inventaris_riwayat: nextDb.inventaris_riwayat.length,
    },
  };
}

export function restoreFromPayload(raw: unknown): {
  safetyBackup: string | null;
  counts: BackupSummaryCounts;
  keptCurrentUsers: boolean;
} {
  const { db, counts, keptCurrentUsers } = normalizeRestoredDb(raw);
  const safetyBackup = createSafetyBackup('pre-restore');
  persistDb(db);
  return { safetyBackup, counts, keptCurrentUsers };
}

export function restoreFromBackupFile(filename: string): {
  safetyBackup: string | null;
  counts: BackupSummaryCounts;
  keptCurrentUsers: boolean;
} {
  const target = resolveSafeBackupPath(filename);
  if (!target || !fs.existsSync(target)) {
    throw new Error('File cadangan tidak ditemukan di server.');
  }
  const raw = JSON.parse(fs.readFileSync(target, 'utf8')) as unknown;
  return restoreFromPayload(raw);
}
