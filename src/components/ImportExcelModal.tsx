import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  api,
  type DuplicateMode,
  type ImportPreviewResponse,
  type ImportTarget,
} from '../lib/api';
import type { BootstrapSnapshot } from '../types/simsar';

interface ImportExcelModalProps {
  target: ImportTarget;
  title: string;
  onClose: () => void;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const TARGET_HINTS: Record<ImportTarget, string> = {
  ruangan: 'Cocok untuk memasukkan seluruh daftar ruangan, gedung, unit/jurusan, dan PJ sekaligus.',
  kategori: 'Tambahkan banyak klasifikasi kategori inventaris sekaligus dari spreadsheet sekolah.',
  'sumber-dana': 'Kode singkat menjadi awalan format barcode Code 128 barang inventaris.',
  kepemilikan: 'Tambahkan variasi status hukum kepemilikan aset dalam satu kali unggah.',
  inventaris:
    'Template sudah menyertakan sheet Referensi Master (kode ruangan, kategori, sumber dana, kepemilikan). Mode "unit" otomatis membuat barcode Code 128 per unit.',
};

const MAX_BYTES = 3 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file dari komputer.'));
    reader.readAsDataURL(file);
  });
}

export function ImportExcelModal({
  target,
  title,
  onClose,
  onSnapshotUpdate,
  onNotify,
}: ImportExcelModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [filename, setFilename] = useState('');
  const [dataUrl, setDataUrl] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<DuplicateMode>('skip');
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'ready' | 'error'>('all');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function runPreview(file: string, url: string, mode: DuplicateMode) {
    setLoadingPreview(true);
    setErrorMsg('');
    try {
      const res = await api.previewImport(target, {
        filename: file,
        dataUrl: url,
        duplicateMode: mode,
      });
      setPreview(res);
    } catch (err) {
      setPreview(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setErrorMsg('Format file harus .xlsx (Excel) atau .csv.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setErrorMsg('Ukuran file maksimal 3 MB.');
      return;
    }
    try {
      const encoded = await readFileAsDataUrl(file);
      setFilename(file.name);
      setDataUrl(encoded);
      setFilterStatus('all');
      await runPreview(file.name, encoded, duplicateMode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat file.');
    }
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    void handleFileSelected(e.target.files?.[0]);
    e.target.value = '';
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    void handleFileSelected(e.dataTransfer.files?.[0]);
  }

  function handleModeChange(mode: DuplicateMode) {
    if (mode === duplicateMode) return;
    setDuplicateMode(mode);
    if (filename && dataUrl) {
      void runPreview(filename, dataUrl, mode);
    }
  }

  async function handleDownloadTemplate() {
    setDownloadingTemplate(true);
    try {
      await api.downloadImportTemplate(target);
      onNotify('Template Excel (.xlsx) berhasil diunduh.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template.', 'error');
    } finally {
      setDownloadingTemplate(false);
    }
  }

  async function handleCommit() {
    if (!filename || !dataUrl || !preview) return;
    const readyCount = preview.summary.baru + preview.summary.update;
    if (readyCount === 0) return;

    setCommitting(true);
    setErrorMsg('');
    try {
      const res = await api.commitImport(target, {
        filename,
        dataUrl,
        duplicateMode,
      });
      onSnapshotUpdate(res.snapshot);
      const parts: string[] = [];
      if (res.summary.created > 0) parts.push(`${res.summary.created} baru`);
      if (res.summary.updated > 0) parts.push(`${res.summary.updated} diperbarui`);
      if (res.summary.skipped > 0) parts.push(`${res.summary.skipped} dilewati`);
      if (res.summary.errors > 0) parts.push(`${res.summary.errors} error`);
      const barcodeNote =
        res.summary.barcodesGenerated > 0
          ? ` (+${res.summary.barcodesGenerated} barcode unit)`
          : '';
      onNotify(`Import selesai: ${parts.join(', ')}${barcodeNote}.`, 'success');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses import data.');
    } finally {
      setCommitting(false);
    }
  }

  const actionableCount = preview ? preview.summary.baru + preview.summary.update : 0;
  const visibleRows = preview
    ? preview.rows.filter((row) => {
        if (filterStatus === 'ready') return row.status === 'baru' || row.status === 'update';
        if (filterStatus === 'error') return row.status === 'error';
        return true;
      })
    : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 animate-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-[#eef1f8] rounded-2xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 simsar-hero text-white flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold leading-tight">
                Import Excel — {title}
              </h2>
              <p className="mt-0.5 text-xs text-violet-100/85 max-w-2xl">
                {TARGET_HINTS[target]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal import"
            className="p-1.5 rounded-lg text-violet-100 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* Template & Upload Bar */}
          <div className="simsar-card p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">1. Siapkan &amp; Unggah File</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Mendukung file <span className="font-mono font-semibold">.xlsx</span> atau{' '}
                  <span className="font-mono font-semibold">.csv</span> (maksimal 3 MB, hingga 1.000 baris).
                </div>
              </div>
              <button
                type="button"
                disabled={downloadingTemplate}
                onClick={() => void handleDownloadTemplate()}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
              >
                {downloadingTemplate ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Unduh Template Excel (.xlsx)
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl px-4 py-5 text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-[#5b21b6] bg-[#ede9fe]'
                  : filename
                    ? 'border-emerald-400 bg-emerald-50/60'
                    : 'border-slate-300 bg-[#f6f8fd] hover:border-[#5b21b6] hover:bg-[#ede9fe]/40'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={handleInputChange}
                className="hidden"
              />
              {loadingPreview ? (
                <div className="flex flex-col items-center gap-1.5 text-[#5b21b6]">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <div className="text-xs font-semibold">Membaca dan memvalidasi file...</div>
                </div>
              ) : filename ? (
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2 text-slate-800">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span className="text-sm font-semibold">{filename}</span>
                  <span className="text-xs text-[#5b21b6] font-semibold underline ml-1">
                    Ganti file
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-slate-600">
                  <Upload className="w-6 h-6 text-[#5b21b6]" />
                  <div className="text-sm font-semibold text-slate-900">
                    Klik untuk pilih file Excel/CSV, atau tarik ke sini
                  </div>
                  <div className="text-xs text-slate-500">
                    Data akan divalidasi terlebih dahulu sebelum disimpan ke database
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Duplicate Mode & Preview */}
          {preview && (
            <>
              <div className="simsar-card p-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      2. Pratinjau &amp; Penanganan Duplikat
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                      Ditemukan <strong>{preview.totalRows}</strong> baris data dari file Anda.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#e6eaf6] self-start md:self-auto">
                    <button
                      type="button"
                      disabled={loadingPreview}
                      onClick={() => handleModeChange('skip')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        duplicateMode === 'skip'
                          ? 'bg-[#5b21b6] text-white shadow-xs'
                          : 'text-slate-700 hover:bg-white/60'
                      }`}
                    >
                      Lewati Duplikat
                    </button>
                    <button
                      type="button"
                      disabled={loadingPreview}
                      onClick={() => handleModeChange('update')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        duplicateMode === 'update'
                          ? 'bg-[#5b21b6] text-white shadow-xs'
                          : 'text-slate-700 hover:bg-white/60'
                      }`}
                    >
                      Perbarui yang Ada
                    </button>
                  </div>
                </div>

                {/* Summary Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-emerald-700">Data Baru</div>
                    <div className="font-display text-xl font-bold text-emerald-900">
                      {preview.summary.baru}
                    </div>
                  </div>
                  <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-sky-700">Diperbarui</div>
                    <div className="font-display text-xl font-bold text-sky-900">
                      {preview.summary.update}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-100 border border-slate-200 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-slate-600">Dilewati</div>
                    <div className="font-display text-xl font-bold text-slate-800">
                      {preview.summary.duplikat}
                    </div>
                  </div>
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-rose-700">Error / Ditolak</div>
                    <div className="font-display text-xl font-bold text-rose-900">
                      {preview.summary.error}
                    </div>
                  </div>
                </div>

                {preview.warnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{preview.warnings.join(' · ')}</span>
                  </div>
                )}

                {/* Filter tabs */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5 text-xs">
                    {(
                      [
                        ['all', `Semua (${preview.totalRows})`],
                        ['ready', `Siap Import (${actionableCount})`],
                        ['error', `Error (${preview.summary.error})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilterStatus(key)}
                        className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          filterStatus === key
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={loadingPreview}
                    onClick={() => void runPreview(filename, dataUrl, duplicateMode)}
                    className="text-xs font-semibold text-[#5b21b6] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingPreview ? 'animate-spin' : ''}`} />
                    Cek ulang
                  </button>
                </div>

                {/* Preview table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr className="simsar-thead text-left font-semibold">
                          <th className="py-2.5 px-3 w-12">Baris</th>
                          <th className="py-2.5 px-3 w-24">Status</th>
                          <th className="py-2.5 px-3 w-28">Kode</th>
                          <th className="py-2.5 px-3">Nama / Uraian</th>
                          <th className="py-2.5 px-3">Keterangan Validasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 bg-white">
                        {visibleRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-slate-500">
                              Tidak ada baris pada filter ini.
                            </td>
                          </tr>
                        ) : (
                          visibleRows.map((row) => (
                            <tr
                              key={row.rowNumber}
                              className={
                                row.status === 'error'
                                  ? 'bg-rose-50/70'
                                  : row.status === 'update'
                                    ? 'bg-sky-50/50'
                                    : row.status === 'duplikat'
                                      ? 'bg-slate-50 text-slate-500'
                                      : 'even:bg-[#f6f8fd]'
                              }
                            >
                              <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                                {row.rowNumber}
                              </td>
                              <td className="py-2 px-3 font-semibold whitespace-nowrap">
                                {row.status === 'baru' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Baru
                                  </span>
                                )}
                                {row.status === 'update' && (
                                  <span className="inline-flex items-center gap-1 text-sky-700">
                                    <RefreshCw className="w-3 h-3" /> Update
                                  </span>
                                )}
                                {row.status === 'duplikat' && (
                                  <span className="text-slate-500">Lewati</span>
                                )}
                                {row.status === 'error' && (
                                  <span className="inline-flex items-center gap-1 text-rose-700">
                                    <XCircle className="w-3.5 h-3.5" /> Error
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                                {row.keyLabel}
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900">{row.title}</div>
                                <div className="text-[11px] text-slate-500 truncate max-w-xs">
                                  {row.detail}
                                </div>
                              </td>
                              <td
                                className={`py-2 px-3 ${
                                  row.status === 'error'
                                    ? 'text-rose-700 font-medium'
                                    : 'text-slate-600'
                                }`}
                              >
                                {row.message}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            {preview
              ? preview.summary.error > 0
                ? 'Baris error akan otomatis dilewati saat import dijalankan.'
                : 'Semua baris yang valid siap disimpan sekaligus.'
              : 'Unggah file untuk melihat pratinjau validasi.'}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!preview || actionableCount === 0 || committing || loadingPreview}
              onClick={() => void handleCommit()}
              className="h-9 px-4 rounded-xl bg-[#5b21b6] hover:bg-[#4c1d95] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer transition-colors"
            >
              {committing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {actionableCount > 0 ? `Import ${actionableCount} Data` : 'Import Data'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
