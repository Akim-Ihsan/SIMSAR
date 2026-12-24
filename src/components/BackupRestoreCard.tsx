import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, type BackupFileInfo, type BackupSummaryCounts } from '../lib/api';
import { formatDateId, type BootstrapSnapshot } from '../types/simsar';

interface BackupRestoreCardProps {
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function summarizeUploadPayload(raw: unknown): BackupSummaryCounts | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.ruangan) || !Array.isArray(obj.kategori) || !Array.isArray(obj.inventaris)) {
    return null;
  }
  const len = (k: string) => (Array.isArray(obj[k]) ? (obj[k] as unknown[]).length : 0);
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

export function BackupRestoreCard({ onSnapshotUpdate, onNotify }: BackupRestoreCardProps) {
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{
    filename: string;
    data: unknown;
    counts: BackupSummaryCounts;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function loadBackups() {
    setLoading(true);
    try {
      const res = await api.listBackups();
      setBackups(res.backups);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar cadangan server.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBackups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleFileSelected(file: File | null) {
    if (!file) return;
    if (file.size > 9 * 1024 * 1024) {
      onNotify('Ukuran file backup melebihi batas 9 MB.', 'error');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const counts = summarizeUploadPayload(parsed);
      if (!counts) {
        onNotify('File JSON bukan cadangan database SIMSAR yang valid.', 'error');
        return;
      }
      setPendingUpload({ filename: file.name, data: parsed, counts });
    } catch {
      onNotify('File gagal dibaca. Pastikan file berformat JSON backup SIMSAR.', 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleRestoreUpload() {
    if (!pendingUpload) return;
    setBusyKey('upload');
    try {
      const res = await api.restoreBackup({ backupData: pendingUpload.data });
      onSnapshotUpdate(res.snapshot);
      setBackups(res.backups);
      setPendingUpload(null);
      onNotify(
        `Pemulihan selesai (${res.counts.inventaris} jenis, ${res.counts.inventaris_unit} unit barcode).${
          res.safetyBackup ? ` Cadangan aman tersimpan: ${res.safetyBackup}.` : ''
        }${res.keptCurrentUsers ? ' Akun pengguna saat ini tetap dipertahankan.' : ''}`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memulihkan file backup.', 'error');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRestoreServerFile(file: BackupFileInfo) {
    if (
      !window.confirm(
        `Pulihkan database dari "${file.filename}"? Sistem akan otomatis menyimpan cadangan kondisi saat ini terlebih dahulu.`
      )
    ) {
      return;
    }
    setBusyKey(file.filename);
    try {
      const res = await api.restoreBackup({ filename: file.filename });
      onSnapshotUpdate(res.snapshot);
      setBackups(res.backups);
      onNotify(
        `Data berhasil dipulihkan dari ${file.filename}.${
          res.safetyBackup ? ` Cadangan aman: ${res.safetyBackup}.` : ''
        }`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memulihkan cadangan.', 'error');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteServerFile(file: BackupFileInfo) {
    if (!window.confirm(`Hapus file cadangan "${file.filename}" dari server?`)) return;
    setBusyKey(file.filename);
    try {
      const res = await api.deleteServerBackup(file.filename);
      setBackups(res.backups);
      onNotify(`Cadangan ${file.filename} dihapus.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus cadangan.', 'error');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="simsar-card overflow-hidden">
      <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#1e1145]">Pulihkan Cadangan (Restore Backup)</h2>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Setiap pemulihan otomatis membuat cadangan pengaman <span className="font-mono">pre-restore-*.json</span> terlebih dahulu dan menjaga akun admin tetap aktif.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadBackups()}
            className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileSelected(e.target.files?.[0] || null)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="h-8 px-3.5 rounded-lg bg-[#5b21b6] hover:bg-[#4c1d95] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Unggah Backup (.json)
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {pendingUpload && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs">
                <div className="font-bold text-amber-950 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  File siap dipulihkan: <span className="font-mono">{pendingUpload.filename}</span>
                </div>
                <div className="text-amber-900 mt-1 tabular-nums">
                  {pendingUpload.counts.inventaris} jenis barang ·{' '}
                  {pendingUpload.counts.inventaris_unit} unit barcode ·{' '}
                  {pendingUpload.counts.ruangan} ruangan ·{' '}
                  {pendingUpload.counts.kategori} kategori ·{' '}
                  {pendingUpload.counts.berita_acara} BAST
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyKey === 'upload'}
                  onClick={() => setPendingUpload(null)}
                  className="h-8 px-3 rounded-lg border border-amber-400 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'upload'}
                  onClick={() => void handleRestoreUpload()}
                  className="h-8 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-55 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {busyKey === 'upload' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  Pulihkan Data Sekarang
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left font-semibold text-slate-700">
                <th className="py-2.5 px-3">File Cadangan Server</th>
                <th className="py-2.5 px-3">Waktu</th>
                <th className="py-2.5 px-3">Ukuran</th>
                <th className="py-2.5 px-3">Isi Data</th>
                <th className="py-2.5 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    {loading
                      ? 'Memuat daftar cadangan...'
                      : 'Belum ada file cadangan otomatis di server (cadangan akan muncul otomatis saat update atau restore).'}
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.filename} className="hover:bg-[#f6f8fd]">
                    <td className="py-2.5 px-3 font-mono font-medium text-[#1e1145]">{b.filename}</td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateId(b.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                      {formatBytes(b.sizeBytes)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                      {b.valid && b.counts
                        ? `${b.counts.inventaris} jenis · ${b.counts.inventaris_unit} unit · ${b.counts.ruangan} ruang`
                        : 'Format tidak valid'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.downloadServerBackup(b.filename);
                              onNotify(`Cadangan ${b.filename} diunduh.`, 'success');
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Gagal mengunduh.', 'error');
                            }
                          }}
                          className="h-7 px-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                          title="Unduh file cadangan"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                        {b.valid && (
                          <button
                            type="button"
                            disabled={busyKey === b.filename}
                            onClick={() => void handleRestoreServerFile(b)}
                            className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {busyKey === b.filename ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3 h-3" />
                            )}
                            Pulihkan
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey === b.filename}
                          onClick={() => void handleDeleteServerFile(b)}
                          className="h-7 px-2 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center cursor-pointer"
                          title="Hapus file cadangan"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
