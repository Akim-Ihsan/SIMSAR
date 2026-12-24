import { useState, type FormEvent } from 'react';
import { Download, Edit3, FileSpreadsheet, Plus, Printer, Trash2, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import type { BootstrapSnapshot, UserAccount } from '../types/simsar';
import { ImportExcelModal } from './ImportExcelModal';

export type MasterType = 'ruangan' | 'kategori' | 'sumber-dana' | 'kepemilikan';

interface MasterDataViewProps {
  type: MasterType;
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onOpenDir?: (roomId: number) => void;
}

const META: Record<MasterType, { title: string; subtitle: string; addLabel: string }> = {
  ruangan: {
    title: 'Master Ruangan',
    subtitle: 'Kelola daftar ruangan, gedung, unit/jurusan, dan penanggung jawab.',
    addLabel: 'Tambah Ruangan',
  },
  kategori: {
    title: 'Master Kategori',
    subtitle: 'Klasifikasi jenis sarana dan prasarana sekolah.',
    addLabel: 'Tambah Kategori',
  },
  'sumber-dana': {
    title: 'Master Sumber Dana',
    subtitle: 'Kode singkat digunakan sebagai awalan format barcode Code 128.',
    addLabel: 'Tambah Sumber Dana',
  },
  kepemilikan: {
    title: 'Master Kepemilikan',
    subtitle: 'Status hukum kepemilikan aset sarana dan prasarana.',
    addLabel: 'Tambah Kepemilikan',
  },
};

export function MasterDataView({
  type,
  snapshot,
  currentUser,
  onSnapshotUpdate,
  onNotify,
  onOpenDir,
}: MasterDataViewProps) {
  const canEdit =
    currentUser.role === 'admin' ||
    (currentUser.role === 'operator' && (type === 'ruangan' || type === 'kategori'));
  const canDelete = currentUser.role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [kode, setKode] = useState('');
  const [nama, setNama] = useState('');
  const [gedung, setGedung] = useState('');
  const [unit, setUnit] = useState('');
  const [pj, setPj] = useState('');
  const [ket, setKet] = useState('');
  const [aktif, setAktif] = useState(true);
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [excelBusy, setExcelBusy] = useState(false);

  const meta = META[type];

  function openAdd() {
    setEditingId(null);
    setKode('');
    setNama('');
    setGedung('');
    setUnit('');
    setPj('');
    setKet('');
    setAktif(true);
    setModalOpen(true);
  }

  function openEdit(row: Record<string, unknown>) {
    setEditingId(Number(row.id));
    setKode(
      String(
        row.kode_ruangan ?? row.kode_kategori ?? row.kode_sumber_dana ?? ''
      )
    );
    setNama(
      String(
        row.nama_ruangan ?? row.nama_kategori ?? row.nama_sumber_dana ?? row.nama_kepemilikan ?? ''
      )
    );
    setGedung(String(row.gedung ?? ''));
    setUnit(String(row.unit ?? ''));
    setPj(String(row.penanggung_jawab ?? ''));
    setKet(String(row.keterangan ?? ''));
    setAktif(Boolean(row.aktif ?? true));
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      let body: Record<string, unknown>;
      if (type === 'ruangan') {
        body = {
          kode_ruangan: kode.trim(),
          nama_ruangan: nama.trim(),
          gedung: gedung.trim(),
          unit: unit.trim(),
          penanggung_jawab: pj.trim(),
          keterangan: ket.trim(),
          aktif,
        };
      } else if (type === 'kategori') {
        body = {
          kode_kategori: kode.trim(),
          nama_kategori: nama.trim(),
          keterangan: ket.trim(),
          aktif,
        };
      } else if (type === 'sumber-dana') {
        body = {
          kode_sumber_dana: kode.trim(),
          nama_sumber_dana: nama.trim(),
          keterangan: ket.trim(),
          aktif,
        };
      } else {
        body = {
          nama_kepemilikan: nama.trim(),
          keterangan: ket.trim(),
          aktif,
        };
      }
      const res = editingId
        ? await api.updateMaster(type, editingId, body)
        : await api.createMaster(type, body);
      onSnapshotUpdate(res.snapshot);
      onNotify(editingId ? 'Data master diperbarui.' : 'Data master ditambahkan.', 'success');
      setModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data master.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: number, label: string) {
    if (!window.confirm(`Hapus "${label}"?`)) return;
    setBusy(true);
    try {
      const res = await api.deleteMaster(type, id);
      onSnapshotUpdate(res.snapshot);
      onNotify(`"${label}" berhasil dihapus.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus data.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function countUsage(id: number): number {
    if (type === 'ruangan') return snapshot.inventaris.filter((i) => i.ruangan_id === id).length;
    if (type === 'kategori') return snapshot.inventaris.filter((i) => i.kategori_id === id).length;
    if (type === 'sumber-dana') return snapshot.inventaris.filter((i) => i.sumber_dana_id === id).length;
    return snapshot.inventaris.filter((i) => i.kepemilikan_id === id).length;
  }

  const rows =
    type === 'ruangan'
      ? snapshot.ruangan
      : type === 'kategori'
        ? snapshot.kategori
        : type === 'sumber-dana'
          ? snapshot.sumber_dana
          : snapshot.kepemilikan;

  return (
    <div className="space-y-5">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Referensi Data Utama</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            {meta.title}
          </h1>
          <p className="mt-1 text-sm text-violet-100/85">{meta.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={excelBusy}
            onClick={async () => {
              setExcelBusy(true);
              try {
                await api.downloadExportExcel(type);
                onNotify(`${meta.title} berhasil diekspor ke Excel (.xlsx).`, 'success');
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Gagal mengekspor Excel.', 'error');
              } finally {
                setExcelBusy(false);
              }
            }}
            className="h-9 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                disabled={excelBusy}
                onClick={async () => {
                  setExcelBusy(true);
                  try {
                    await api.downloadImportTemplate(type);
                    onNotify('Template Excel (.xlsx) berhasil diunduh.', 'success');
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template.', 'error');
                  } finally {
                    setExcelBusy(false);
                  }
                }}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/40 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Template Excel
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors shadow-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel
              </button>
              <button
                type="button"
                onClick={openAdd}
                className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {meta.addLabel}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="simsar-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="simsar-thead text-left text-xs font-semibold">
                {type !== 'kepemilikan' && <th className="py-3 px-4">Kode</th>}
                <th className="py-3 px-4">Nama</th>
                {type === 'ruangan' && <th className="py-3 px-4">Gedung / Unit</th>}
                {type === 'ruangan' && <th className="py-3 px-4">Penanggung Jawab</th>}
                {type !== 'ruangan' && <th className="py-3 px-4">Keterangan</th>}
                <th className="py-3 px-4 text-right">Dipakai</th>
                <th className="py-3 px-4">Status</th>
                {(canEdit || (type === 'ruangan' && Boolean(onOpenDir))) && (
                  <th className="py-3 px-4 text-right">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {rows.map((row) => {
                const r = row as unknown as Record<string, unknown>;
                const id = Number(r.id);
                const code = String(r.kode_ruangan ?? r.kode_kategori ?? r.kode_sumber_dana ?? '');
                const label = String(
                  r.nama_ruangan ?? r.nama_kategori ?? r.nama_sumber_dana ?? r.nama_kepemilikan ?? ''
                );
                const usage = countUsage(id);
                return (
                  <tr key={id} className="even:bg-[#f6f8fd] hover:bg-[#ede9fe]/55 transition-colors">
                    {type !== 'kepemilikan' && (
                      <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                        {code}
                      </td>
                    )}
                    <td className="py-2.5 px-4 font-medium text-slate-900">{label}</td>
                    {type === 'ruangan' && (
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {[String(r.gedung || ''), String(r.unit || '')].filter(Boolean).join(' · ') || '-'}
                      </td>
                    )}
                    {type === 'ruangan' && (
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {String(r.penanggung_jawab || '-')}
                      </td>
                    )}
                    {type !== 'ruangan' && (
                      <td className="py-2.5 px-4 text-xs text-slate-500 max-w-sm truncate">
                        {String(r.keterangan || '-')}
                      </td>
                    )}
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                      {usage}
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <span className={r.aktif ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                        {r.aktif ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    {(canEdit || (type === 'ruangan' && Boolean(onOpenDir))) && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {type === 'ruangan' && onOpenDir && (
                            <button
                              type="button"
                              onClick={() => onOpenDir(id)}
                              className="h-7 px-2.5 rounded-lg bg-[#ede9fe] hover:bg-[#ddd6fe] text-[#4c1d95] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title={`Cetak Daftar Inventaris Ruangan ${label}`}
                            >
                              <Printer className="w-3 h-3" />
                              DIR
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
                              className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              aria-label={`Edit ${label}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDelete(id, label)}
                              className="p-1.5 rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              aria-label={`Hapus ${label}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 animate-backdrop"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 simsar-hero text-white flex items-center justify-between">
              <h2 className="font-display font-bold">
                {editingId ? 'Edit Data Master' : meta.addLabel}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-violet-100 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              {type !== 'kepemilikan' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {type === 'sumber-dana' ? 'Kode Barcode (huruf/angka)' : 'Kode'}
                  </label>
                  <input
                    type="text"
                    required
                    value={kode}
                    onChange={(e) => setKode(e.target.value.toUpperCase())}
                    placeholder={type === 'ruangan' ? 'R-LAB-01' : type === 'sumber-dana' ? 'BOS' : 'KOMJAR'}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama</label>
                <input
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              {type === 'ruangan' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Gedung</label>
                    <input
                      type="text"
                      value={gedung}
                      onChange={(e) => setGedung(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Unit / Jurusan</label>
                    <input
                      type="text"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              )}
              {type === 'ruangan' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Penanggung Jawab</label>
                  <input
                    type="text"
                    value={pj}
                    onChange={(e) => setPj(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Keterangan</label>
                <textarea
                  rows={2}
                  value={ket}
                  onChange={(e) => setKet(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={aktif}
                  onChange={(e) => setAktif(e.target.checked)}
                  className="rounded border-slate-300 text-[#4F39B8]"
                />
                Status aktif
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold cursor-pointer"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {importOpen && (
        <ImportExcelModal
          target={type}
          title={meta.title}
          onClose={() => setImportOpen(false)}
          onSnapshotUpdate={onSnapshotUpdate}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
