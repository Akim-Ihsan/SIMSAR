import type { AuthSessionResponse, AuthStatusResponse, BootstrapSnapshot, SchoolProfile } from '../types/simsar';

export interface ScannedNotaItem {
  nama_barang: string;
  kategori_kode: string;
  merk: string;
  tipe_model: string;
  nomor_seri: string;
  jumlah: number;
  harga_total: number;
  catatan: string;
}

export interface ScanNotaResponse {
  toko: string;
  tanggal_pembelian: string;
  nomor_nota: string;
  catatan_umum: string;
  items: ScannedNotaItem[];
}

export type ImportTarget =
  | 'ruangan'
  | 'kategori'
  | 'sumber-dana'
  | 'kepemilikan'
  | 'inventaris';

export type DuplicateMode = 'skip' | 'update';

export interface ImportPreviewRow {
  rowNumber: number;
  status: 'baru' | 'update' | 'duplikat' | 'error';
  keyLabel: string;
  title: string;
  detail: string;
  message: string;
}

export interface ImportPreviewResponse {
  target: ImportTarget;
  filename: string;
  totalRows: number;
  summary: {
    baru: number;
    update: number;
    duplikat: number;
    error: number;
  };
  warnings: string[];
  rows: ImportPreviewRow[];
}

export interface ImportCommitResponse {
  summary: {
    target: ImportTarget;
    created: number;
    updated: number;
    skipped: number;
    errors: number;
    barcodesGenerated: number;
    sampleErrors: string[];
  };
  snapshot: BootstrapSnapshot;
}

export interface UpdateCommitInfo {
  hash: string;
  message: string;
  author: string;
  date: string;
}

export interface UpdateStatusResponse {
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

export interface ApplyUpdateResponse {
  ok: boolean;
  alreadyUpToDate?: boolean;
  previousCommit: string;
  newCommit: string;
  backupFile: string | null;
  restartScheduled: boolean;
  steps: Array<{
    step: string;
    ok: boolean;
    durationMs: number;
    output: string;
  }>;
  message: string;
}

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

export interface RestoreBackupResponse {
  safetyBackup: string | null;
  counts: BackupSummaryCounts;
  keptCurrentUsers: boolean;
  backups: BackupFileInfo[];
  snapshot: BootstrapSnapshot;
}

let sessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }
  const resp = await fetch(path, { ...init, headers });
  if (!resp.ok) {
    let message = `Permintaan gagal (${resp.status})`;
    try {
      const data = (await resp.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore non-json error
    }
    throw new ApiError(message, resp.status);
  }
  return (await resp.json()) as T;
}

export async function downloadProtectedFile(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }
  const resp = await fetch(path, { headers });
  if (!resp.ok) {
    let message = `Gagal mengunduh file (${resp.status})`;
    try {
      const data = (await resp.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore
    }
    throw new ApiError(message, resp.status);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Safely escapes CSV cells including formula-injection prefixes.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]): void {
  const bom = '\uFEFF';
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  authStatus: () => request<AuthStatusResponse>('/api/auth/status'),
  bootstrapAdmin: (body: { name: string; email: string; password: string }) =>
    request<AuthSessionResponse>('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  me: () => request<{ user: AuthSessionResponse['user'] }>('/api/auth/me'),
  bootstrap: () => request<BootstrapSnapshot>('/api/bootstrap'),

  createInventaris: (body: Record<string, unknown>) =>
    request<{ item: { id: number }; snapshot: BootstrapSnapshot }>('/api/inventaris', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  scanNota: (dataUrl: string) =>
    request<ScanNotaResponse>('/api/inventaris/scan-nota', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),
  updateInventaris: (id: number, body: Record<string, unknown>) =>
    request<{ item: { id: number }; snapshot: BootstrapSnapshot }>(`/api/inventaris/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteInventaris: (id: number) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/inventaris/${id}`, { method: 'DELETE' }),
  generateBarcodes: (id: number) =>
    request<{ createdCount: number; snapshot: BootstrapSnapshot }>(
      `/api/inventaris/${id}/generate-barcodes`,
      { method: 'POST' }
    ),
  updateUnit: (id: number, body: Record<string, unknown>) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/units/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  uploadFoto: (inventarisId: number, body: { jenis: string; keterangan: string; dataUrl: string }) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/inventaris/${inventarisId}/foto`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteFoto: (fotoId: number) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/foto/${fotoId}`, { method: 'DELETE' }),

  verify: (body: {
    ids: number[];
    kondisi?: string;
    status_fisik?: string;
    ruangan_id?: number;
    catatan?: string;
  }) =>
    request<{ verifiedCount: number; snapshot: BootstrapSnapshot }>('/api/verifikasi', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createBast: (body: Record<string, unknown>) =>
    request<{ snapshot: BootstrapSnapshot }>('/api/serah-terima', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  sahkanBast: (id: number) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/serah-terima/${id}/sahkan`, {
      method: 'POST',
    }),
  deleteBast: (id: number) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/serah-terima/${id}`, { method: 'DELETE' }),

  createMaster: (type: 'ruangan' | 'kategori' | 'sumber-dana' | 'kepemilikan', body: Record<string, unknown>) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/master/${type}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateMaster: (
    type: 'ruangan' | 'kategori' | 'sumber-dana' | 'kepemilikan',
    id: number,
    body: Record<string, unknown>
  ) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/master/${type}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteMaster: (type: 'ruangan' | 'kategori' | 'sumber-dana' | 'kepemilikan', id: number) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/master/${type}/${id}`, {
      method: 'DELETE',
    }),

  createUser: (body: { name: string; email: string; password: string; role: string }) =>
    request<{ snapshot: BootstrapSnapshot }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateUser: (id: number, body: Record<string, unknown>) =>
    request<{ snapshot: BootstrapSnapshot }>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  loadSampleData: () =>
    request<{ createdCount: number; snapshot: BootstrapSnapshot }>('/api/admin/load-sample', {
      method: 'POST',
    }),
  resetData: (confirmPhrase: string) =>
    request<{
      summary: { deletedInventaris: number; deletedUnits: number; deletedBast: number; deletedRiwayat: number };
      snapshot: BootstrapSnapshot;
    }>('/api/admin/reset-data', {
      method: 'POST',
      body: JSON.stringify({ confirmPhrase }),
    }),
  downloadSchemaSql: () => downloadProtectedFile('/api/admin/schema.sql', 'simsar-smkn1geger-mariadb.sql'),
  downloadBackupJson: () =>
    downloadProtectedFile(
      '/api/admin/backup',
      `simsar-backup-${new Date().toISOString().slice(0, 10)}.json`
    ),

  downloadImportTemplate: (target: ImportTarget) =>
    downloadProtectedFile(`/api/import/template/${target}`, `template-import-${target}.xlsx`),
  downloadExportExcel: (target: ImportTarget) =>
    downloadProtectedFile(
      `/api/export/${target}.xlsx`,
      `simsar-${target}-${new Date().toISOString().slice(0, 10)}.xlsx`
    ),
  previewImport: (
    target: ImportTarget,
    body: { filename: string; dataUrl: string; duplicateMode: DuplicateMode }
  ) =>
    request<ImportPreviewResponse>(`/api/import/${target}/preview`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  commitImport: (
    target: ImportTarget,
    body: { filename: string; dataUrl: string; duplicateMode: DuplicateMode }
  ) =>
    request<ImportCommitResponse>(`/api/import/${target}/commit`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  checkUpdates: (params?: { repoUrl?: string; branch?: string }) => {
    const qs = new URLSearchParams();
    if (params?.repoUrl) qs.set('repoUrl', params.repoUrl);
    if (params?.branch) qs.set('branch', params.branch);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<UpdateStatusResponse>(`/api/admin/system/update-status${suffix}`);
  },
  applyUpdate: () =>
    request<ApplyUpdateResponse>('/api/admin/system/apply-update', {
      method: 'POST',
      body: JSON.stringify({ confirmed: true }),
    }),

  listBackups: () => request<{ backups: BackupFileInfo[] }>('/api/admin/backups'),
  downloadServerBackup: (filename: string) =>
    downloadProtectedFile(`/api/admin/backups/${encodeURIComponent(filename)}`, filename),
  deleteServerBackup: (filename: string) =>
    request<{ ok: boolean; backups: BackupFileInfo[] }>(
      `/api/admin/backups/${encodeURIComponent(filename)}`,
      { method: 'DELETE' }
    ),
  restoreBackup: (payload: { filename?: string; backupData?: unknown }) =>
    request<RestoreBackupResponse>('/api/admin/backups/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveSchoolProfile: (profile: SchoolProfile) =>
    request<{ school_profile: SchoolProfile; snapshot: BootstrapSnapshot }>(
      '/api/admin/school-profile',
      {
        method: 'PUT',
        body: JSON.stringify(profile),
      }
    ),
};
