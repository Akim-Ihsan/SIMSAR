import { useEffect, useState, type FormEvent } from 'react';
import { Check, FileText, Loader2, Plus, Printer, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { downloadBastPdf } from '../lib/pdf';
import {
  formatDateId,
  type BeritaAcara,
  type BootstrapSnapshot,
  type JenisSerahTerima,
  type KondisiBarang,
  type UserAccount,
} from '../types/simsar';
import { KopSuratResmi } from './KopSuratResmi';

interface BastViewProps {
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  preselectedItemIds?: number[];
  onClearPreselected?: () => void;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function BastView({
  snapshot,
  currentUser,
  preselectedItemIds,
  onClearPreselected,
  onSnapshotUpdate,
  onNotify,
}: BastViewProps) {
  const canManage = currentUser.role === 'admin' || currentUser.role === 'operator';
  const [showCreate, setShowCreate] = useState(false);
  const [printingBast, setPrintingBast] = useState<BeritaAcara | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Create form state
  const [tanggal, setTanggal] = useState(new Date().toISOString().slice(0, 10));
  const [jenis, setJenis] = useState<JenisSerahTerima>('Perpindahan Lokasi');
  const [p1Nama, setP1Nama] = useState(currentUser.name);
  const [p1Jabatan, setP1Jabatan] = useState('Pengurus Barang');
  const [p2Nama, setP2Nama] = useState('');
  const [p2Jabatan, setP2Jabatan] = useState('Penanggung Jawab Ruangan');
  const [ruangAsalId, setRuangAsalId] = useState<string>('');
  const [ruangTujuanId, setRuangTujuanId] = useState<string>(String(snapshot.ruangan[0]?.id || ''));
  const [keterangan, setKeterangan] = useState('');
  const [draftItems, setDraftItems] = useState<
    Array<{ inventaris_id: number; jumlah: number; kondisi: KondisiBarang; keterangan: string }>
  >([]);

  useEffect(() => {
    if (preselectedItemIds && preselectedItemIds.length > 0) {
      const pre = preselectedItemIds
        .map((id) => snapshot.inventaris.find((i) => i.id === id))
        .filter((i): i is NonNullable<typeof i> => Boolean(i))
        .map((i) => ({
          inventaris_id: i.id,
          jumlah: i.jumlah,
          kondisi: i.kondisi,
          keterangan: '',
        }));
      if (pre.length > 0) {
        setDraftItems(pre);
        setShowCreate(true);
      }
      onClearPreselected?.();
    }
  }, [preselectedItemIds, snapshot.inventaris, onClearPreselected]);

  function addDraftRow() {
    const first = snapshot.inventaris.find(
      (i) => i.status_inventaris === 'Aktif' && i.status_fisik === 'Ada'
    );
    if (!first) {
      onNotify('Belum ada barang aktif yang dapat ditambahkan.', 'error');
      return;
    }
    setDraftItems((prev) => [
      ...prev,
      { inventaris_id: first.id, jumlah: 1, kondisi: first.kondisi, keterangan: '' },
    ]);
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (draftItems.length === 0) {
      onNotify('Tambahkan minimal satu barang ke berita acara.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.createBast({
        tanggal,
        jenis_serah_terima: jenis,
        pihak_pertama_nama: p1Nama.trim(),
        pihak_pertama_jabatan: p1Jabatan.trim(),
        pihak_kedua_nama: p2Nama.trim(),
        pihak_kedua_jabatan: p2Jabatan.trim(),
        ruangan_asal_id: ruangAsalId ? Number(ruangAsalId) : null,
        ruangan_tujuan_id: ruangTujuanId ? Number(ruangTujuanId) : null,
        keterangan: keterangan.trim(),
        items: draftItems,
      });
      onSnapshotUpdate(res.snapshot);
      onNotify('Draft Berita Acara Serah Terima berhasil dibuat.', 'success');
      setShowCreate(false);
      setDraftItems([]);
      setP2Nama('');
      setKeterangan('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat BAST.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSahkan(ba: BeritaAcara) {
    if (
      !window.confirm(
        `Sahkan ${ba.nomor_ba}? Lokasi, penanggung jawab, dan barcode unit akan otomatis berpindah (pemindahan sebagian akan memecah data inventaris).`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await api.sahkanBast(ba.id);
      onSnapshotUpdate(res.snapshot);
      onNotify(`${ba.nomor_ba} disahkan dan mutasi inventaris tercatat.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengesahkan BAST.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft(ba: BeritaAcara) {
    if (!window.confirm(`Hapus draft ${ba.nomor_ba}?`)) return;
    setBusy(true);
    try {
      const res = await api.deleteBast(ba.id);
      onSnapshotUpdate(res.snapshot);
      onNotify('Draft BAST dihapus.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus draft.', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (printingBast) {
    const details = snapshot.berita_acara_detail.filter(
      (d) => d.berita_acara_id === printingBast.id
    );
    const roomDest = snapshot.ruangan.find((r) => r.id === printingBast.ruangan_tujuan_id);
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between no-print">
          <button
            type="button"
            onClick={() => setPrintingBast(null)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Kembali ke Daftar BAST
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                try {
                  const filename = await downloadBastPdf(snapshot, printingBast);
                  onNotify(`PDF BAST diunduh (${filename}).`, 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Gagal membuat PDF BAST.', 'error');
                } finally {
                  setPdfBusy(false);
                }
              }}
              className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              Unduh PDF Resmi
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak Dokumen
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-3xl mx-auto print-surface text-slate-900">
          <KopSuratResmi profile={snapshot.school_profile} />

          <div className="text-center mt-6">
            <h2 className="font-display text-lg font-bold underline">
              BERITA ACARA SERAH TERIMA INVENTARIS
            </h2>
            <div className="font-mono text-xs mt-1">Nomor: {printingBast.nomor_ba}</div>
          </div>

          <p className="mt-6 text-sm leading-relaxed">
            Pada tanggal <strong>{formatDateId(printingBast.tanggal)}</strong>, kami yang bertanda
            tangan di bawah ini telah melaksanakan <strong>{printingBast.jenis_serah_terima}</strong>{' '}
            sarana dan prasarana sekolah
            {roomDest ? ` menuju ${roomDest.nama_ruangan}` : ''} dengan rincian sebagai berikut:
          </p>

          <div className="mt-4 grid grid-cols-2 gap-6 text-sm">
            <div>
              <div className="text-xs font-semibold text-slate-500">PIHAK PERTAMA (MENYERAHKAN)</div>
              <div className="font-semibold mt-0.5">{printingBast.pihak_pertama_nama}</div>
              <div className="text-xs text-slate-600">{printingBast.pihak_pertama_jabatan}</div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500">PIHAK KEDUA (MENERIMA)</div>
              <div className="font-semibold mt-0.5">{printingBast.pihak_kedua_nama}</div>
              <div className="text-xs text-slate-600">{printingBast.pihak_kedua_jabatan}</div>
            </div>
          </div>

          <table className="w-full mt-6 text-xs border-collapse border border-slate-400">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 py-2 px-2 text-center w-10">No</th>
                <th className="border border-slate-400 py-2 px-2 text-left">Kode</th>
                <th className="border border-slate-400 py-2 px-2 text-left">Nama Barang</th>
                <th className="border border-slate-400 py-2 px-2 text-center">Jumlah</th>
                <th className="border border-slate-400 py-2 px-2 text-left">Kondisi</th>
              </tr>
            </thead>
            <tbody>
              {details.map((d, idx) => {
                const item = snapshot.inventaris.find((i) => i.id === d.inventaris_id);
                return (
                  <tr key={d.id}>
                    <td className="border border-slate-400 py-2 px-2 text-center">{idx + 1}</td>
                    <td className="border border-slate-400 py-2 px-2 font-mono">
                      {item?.kode_inventaris || '-'}
                    </td>
                    <td className="border border-slate-400 py-2 px-2">
                      {item?.nama_barang || '-'}
                    </td>
                    <td className="border border-slate-400 py-2 px-2 text-center tabular-nums">
                      {d.jumlah}
                    </td>
                    <td className="border border-slate-400 py-2 px-2">{d.kondisi}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {printingBast.keterangan && (
            <p className="mt-4 text-xs text-slate-700">Catatan: {printingBast.keterangan}</p>
          )}

          <div className="mt-12 grid grid-cols-2 gap-10 text-center text-sm">
            <div>
              <div>Pihak Pertama,</div>
              <div className="h-20" />
              <div className="font-semibold underline">{printingBast.pihak_pertama_nama}</div>
              <div className="text-xs text-slate-600">{printingBast.pihak_pertama_jabatan}</div>
            </div>
            <div>
              <div>Pihak Kedua,</div>
              <div className="h-20" />
              <div className="font-semibold underline">{printingBast.pihak_kedua_nama}</div>
              <div className="text-xs text-slate-600">{printingBast.pihak_kedua_jabatan}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Serah Terima &amp; Mutasi Aset</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Berita Acara Serah Terima (BAST)
          </h1>
          <p className="mt-1 text-sm text-violet-100/85">
            Pengesahan BAST otomatis memindahkan lokasi, penanggung jawab, barcode unit, dan memecah data bila sebagian.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setShowCreate(true);
              if (draftItems.length === 0) addDraftRow();
            }}
            className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Berita Acara
          </button>
        )}
      </div>

      {snapshot.berita_acara.length === 0 ? (
        <div className="simsar-card p-10 text-center text-sm text-slate-600">
          Belum ada Berita Acara Serah Terima. Buat draft BAST untuk mencatat perpindahan atau alih penanggung jawab.
        </div>
      ) : (
        <div className="space-y-3">
          {snapshot.berita_acara.map((ba) => {
            const details = snapshot.berita_acara_detail.filter((d) => d.berita_acara_id === ba.id);
            const rTujuan = snapshot.ruangan.find((r) => r.id === ba.ruangan_tujuan_id);
            const totalUnits = details.reduce((a, b) => a + b.jumlah, 0);
            return (
              <div
                key={ba.id}
                className="simsar-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#6d28d9]/40 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#461b8d]">{ba.nomor_ba}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span
                      className={`font-semibold ${
                        ba.status === 'Disahkan' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {ba.status}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-slate-600 tabular-nums">{formatDateId(ba.tanggal)}</span>
                  </div>
                  <div className="font-display font-bold text-slate-900">
                    {ba.jenis_serah_terima} — {ba.pihak_pertama_nama} → {ba.pihak_kedua_nama}
                  </div>
                  <div className="text-xs text-slate-600">
                    {details.length} jenis ({totalUnits} unit)
                    {rTujuan ? ` · Tujuan: ${rTujuan.nama_ruangan}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setPrintingBast(ba)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Resmi
                  </button>
                  {canManage && ba.status === 'Draft' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSahkan(ba)}
                        className="px-3 py-1.5 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Sahkan
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteDraft(ba)}
                        className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                        aria-label="Hapus draft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Drawer */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end animate-backdrop no-print"
          onClick={() => setShowCreate(false)}
        >
          <div
            className="w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col animate-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 simsar-hero text-white flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                Buat Draft Berita Acara
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-2 rounded-lg text-violet-100 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jenis Serah Terima
                  </label>
                  <select
                    value={jenis}
                    onChange={(e) => setJenis(e.target.value as JenisSerahTerima)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="Perpindahan Lokasi">Perpindahan Lokasi</option>
                    <option value="Alih Penanggung Jawab">Alih Penanggung Jawab</option>
                    <option value="Inventaris Baru">Inventaris Baru</option>
                    <option value="Pengembalian">Pengembalian</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pihak Pertama (Nama)
                  </label>
                  <input
                    type="text"
                    required
                    value={p1Nama}
                    onChange={(e) => setP1Nama(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jabatan Pihak Pertama
                  </label>
                  <input
                    type="text"
                    required
                    value={p1Jabatan}
                    onChange={(e) => setP1Jabatan(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pihak Kedua (Nama Penerima)
                  </label>
                  <input
                    type="text"
                    required
                    value={p2Nama}
                    onChange={(e) => setP2Nama(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jabatan Pihak Kedua
                  </label>
                  <input
                    type="text"
                    required
                    value={p2Jabatan}
                    onChange={(e) => setP2Jabatan(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ruangan Asal (opsional)
                  </label>
                  <select
                    value={ruangAsalId}
                    onChange={(e) => setRuangAsalId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Sesuai lokasi barang</option>
                    {snapshot.ruangan.map((r) => (
                      <option key={r.id} value={String(r.id)}>
                        {r.nama_ruangan}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ruangan Tujuan
                  </label>
                  <select
                    value={ruangTujuanId}
                    onChange={(e) => setRuangTujuanId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {snapshot.ruangan.map((r) => (
                      <option key={r.id} value={String(r.id)}>
                        {r.nama_ruangan}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Rincian Barang</span>
                  <button
                    type="button"
                    onClick={addDraftRow}
                    className="text-xs font-medium text-[#4F39B8] hover:underline cursor-pointer"
                  >
                    + Tambah Baris
                  </button>
                </div>
                {draftItems.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={row.inventaris_id}
                      onChange={(e) => {
                        const nextId = Number(e.target.value);
                        const item = snapshot.inventaris.find((i) => i.id === nextId);
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, inventaris_id: nextId, kondisi: item?.kondisi || r.kondisi }
                              : r
                          )
                        );
                      }}
                      className="col-span-6 h-9 px-2 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      {snapshot.inventaris
                        .filter((i) => i.status_inventaris === 'Aktif' && i.status_fisik === 'Ada')
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.nama_barang} (stok: {i.jumlah})
                          </option>
                        ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={row.jumlah}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, jumlah: Math.max(1, Number(e.target.value) || 1) } : r
                          )
                        )
                      }
                      className="col-span-2 h-9 px-2 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
                    />
                    <select
                      value={row.kondisi}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, kondisi: e.target.value as KondisiBarang } : r
                          )
                        )
                      }
                      className="col-span-3 h-9 px-2 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="Baik">Baik</option>
                      <option value="Rusak Ringan">Rusak Ringan</option>
                      <option value="Rusak Berat">Rusak Berat</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-red-600 flex justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Keterangan</label>
                <textarea
                  rows={2}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold cursor-pointer"
                >
                  {busy ? 'Menyimpan...' : 'Simpan Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
