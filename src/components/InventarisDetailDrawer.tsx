import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Barcode,
  Check,
  Edit3,
  History,
  ImagePlus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  KONDISI_STYLES,
  formatDateId,
  formatRupiah,
  getInventarisQualityIssues,
  type BootstrapSnapshot,
  type Inventaris,
  type JenisFoto,
  type KondisiBarang,
  type StatusFisik,
  type UserAccount,
} from '../types/simsar';
import { BarcodeSvg } from './BarcodeSvg';

interface InventarisDetailDrawerProps {
  item: Inventaris | null;
  focusUnitId?: number | null;
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  onClose: () => void;
  onEdit: (item: Inventaris) => void;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onPrintBarcodeForItem: (itemId: number) => void;
}

type DrawerTab = 'ringkasan' | 'barcode' | 'foto' | 'riwayat';

export function InventarisDetailDrawer({
  item,
  focusUnitId,
  snapshot,
  currentUser,
  onClose,
  onEdit,
  onSnapshotUpdate,
  onNotify,
  onPrintBarcodeForItem,
}: InventarisDetailDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('ringkasan');
  const [busy, setBusy] = useState(false);
  const [verifCatatan, setVerifCatatan] = useState('');
  const [fotoJenis, setFotoJenis] = useState<JenisFoto>('utama');
  const [fotoKet, setFotoKet] = useState('');
  const [editingUnitSn, setEditingUnitSn] = useState<Record<number, string>>({});

  const canManage = currentUser.role === 'admin' || currentUser.role === 'operator';

  useEffect(() => {
    if (focusUnitId) {
      setTab('barcode');
    } else {
      setTab('ringkasan');
    }
    setVerifCatatan('');
    setEditingUnitSn({});
  }, [item?.id, focusUnitId]);

  if (!item) return null;

  const kategori = snapshot.kategori.find((k) => k.id === item.kategori_id);
  const ruangan = snapshot.ruangan.find((r) => r.id === item.ruangan_id);
  const sumberDana = snapshot.sumber_dana.find((s) => s.id === item.sumber_dana_id);
  const kepemilikan = snapshot.kepemilikan.find((k) => k.id === item.kepemilikan_id);
  const verifier = snapshot.users.find((u) => u.id === item.verified_by);
  const units = snapshot.inventaris_unit.filter((u) => u.inventaris_id === item.id);
  const photos = snapshot.inventaris_foto.filter((f) => f.inventaris_id === item.id);
  const verifs = snapshot.inventaris_verifikasi.filter((v) => v.inventaris_id === item.id);
  const histories = snapshot.inventaris_riwayat.filter((r) => r.inventaris_id === item.id);
  const qualityIssues = getInventarisQualityIssues(item, snapshot.inventaris_unit);
  const kondisiStyle = KONDISI_STYLES[item.kondisi];

  async function handleQuickVerify() {
    if (!item) return;
    setBusy(true);
    try {
      const res = await api.verify({
        ids: [item.id],
        catatan: verifCatatan.trim() || 'Diverifikasi melalui panel detail',
      });
      onSnapshotUpdate(res.snapshot);
      setVerifCatatan('');
      onNotify(`${item.nama_barang} berhasil diverifikasi.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memverifikasi barang.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateBarcodes() {
    if (!item) return;
    setBusy(true);
    try {
      const res = await api.generateBarcodes(item.id);
      onSnapshotUpdate(res.snapshot);
      onNotify(`${res.createdCount} barcode unit Code 128 berhasil dibuat.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat barcode.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateUnit(
    unitId: number,
    patch: { nomor_seri?: string; kondisi?: KondisiBarang; status_fisik?: StatusFisik; verifyNow?: boolean }
  ) {
    setBusy(true);
    try {
      const res = await api.updateUnit(unitId, patch);
      onSnapshotUpdate(res.snapshot);
      onNotify(patch.verifyNow ? 'Unit terverifikasi.' : 'Data unit diperbarui.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui unit.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleFotoChange(e: ChangeEvent<HTMLInputElement>) {
    if (!item) return;
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      onNotify('Ukuran foto maksimal 3 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setBusy(true);
      try {
        const res = await api.uploadFoto(item.id, {
          jenis: fotoJenis,
          keterangan: fotoKet.trim(),
          dataUrl,
        });
        onSnapshotUpdate(res.snapshot);
        setFotoKet('');
        onNotify('Foto inventaris berhasil diunggah.', 'success');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Gagal mengunggah foto.', 'error');
      } finally {
        setBusy(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleDeleteFoto(fotoId: number) {
    setBusy(true);
    try {
      const res = await api.deleteFoto(fotoId);
      onSnapshotUpdate(res.snapshot);
      onNotify('Foto dihapus.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus foto.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteItem() {
    if (!item) return;
    if (!window.confirm(`Hapus "${item.nama_barang}" (${item.kode_inventaris})? Nomor barcode yang sudah terbit tidak akan dipakai ulang.`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await api.deleteInventaris(item.id);
      onSnapshotUpdate(res.snapshot);
      onNotify('Data inventaris dihapus.', 'success');
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus barang.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 bg-slate-950/35 flex justify-end animate-backdrop no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col animate-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-4 simsar-hero text-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-mono text-violet-200/95">
                {item.kode_inventaris} · {kategori?.nama_kategori || '-'}
              </div>
              <h2 className="mt-1 font-display text-lg font-bold text-white leading-snug">
                {item.nama_barang}
              </h2>
              <div className="mt-1.5 flex items-center flex-wrap gap-2 text-xs text-violet-100/90">
                <span className="font-semibold text-white">{item.kondisi}</span>
                <span aria-hidden="true" className="text-violet-300/60">·</span>
                <span>Fisik: {item.status_fisik}</span>
                <span aria-hidden="true" className="text-violet-300/60">·</span>
                <span className="tabular-nums">{item.jumlah} unit</span>
                <span aria-hidden="true" className="text-violet-300/60">·</span>
                <span className={item.tanggal_verifikasi ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                  {item.tanggal_verifikasi
                    ? `Terverifikasi ${formatDateId(item.tanggal_verifikasi)}`
                    : 'Belum verifikasi'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-violet-100 hover:bg-white/15 hover:text-white cursor-pointer shrink-0"
              aria-label="Tutup panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Action strip */}
          {canManage && (
            <div className="mt-4 flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onEdit(item)}
                className="px-3 py-1.5 rounded-lg bg-white text-[#2b1463] hover:bg-violet-50 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => onPrintBarcodeForItem(item.id)}
                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Label Barcode
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteItem}
                className="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-600 border border-rose-300/40 text-xs font-semibold text-rose-100 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus
              </button>
            </div>
          )}

          {/* Segmented tabs */}
          <div className="mt-4 flex items-center gap-1 -mb-4">
            {(
              [
                ['ringkasan', 'Ringkasan'],
                ['barcode', `Unit Barcode (${units.length})`],
                ['foto', `Foto (${photos.length})`],
                ['riwayat', 'Riwayat'],
              ] as Array<[DrawerTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  tab === key
                    ? 'border-amber-300 text-white'
                    : 'border-transparent text-violet-200/80 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {tab === 'ringkasan' && (
            <>
              {qualityIssues.length > 0 && (
                <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/70">
                  <div className="text-xs font-semibold text-amber-900">
                    Kelengkapan data perlu diperbaiki ({qualityIssues.length})
                  </div>
                  <div className="mt-1 text-xs text-amber-800 leading-relaxed">
                    {qualityIssues.map((q) => q.label).join(' · ')}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3.5 rounded-xl bg-emerald-50">
                  <div className="text-xs font-semibold text-emerald-800">Baik</div>
                  <div className="mt-0.5 text-2xl font-display font-extrabold text-emerald-700 tabular-nums">
                    {item.jumlah_baik}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50">
                  <div className="text-xs font-semibold text-amber-800">Rusak Ringan</div>
                  <div className="mt-0.5 text-2xl font-display font-extrabold text-amber-700 tabular-nums">
                    {item.jumlah_rusak_ringan}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-rose-50">
                  <div className="text-xs font-semibold text-rose-800">Rusak Berat</div>
                  <div className="mt-0.5 text-2xl font-display font-extrabold text-rose-700 tabular-nums">
                    {item.jumlah_rusak_berat}
                  </div>
                </div>
              </div>

              <dl className="divide-y divide-slate-100 text-sm">
                {[
                  ['Merk / Tipe', [item.merk, item.tipe_model].filter(Boolean).join(' · ') || '-'],
                  ['Nomor Seri Induk', item.nomor_seri || '-'],
                  ['Mode Pelacakan', item.mode_pelacakan === 'unit' ? 'Per Unit (Barcode Code 128)' : 'Kolektif (Kuantitas)'],
                  ['Ruangan', ruangan ? `${ruangan.kode_ruangan} — ${ruangan.nama_ruangan}${ruangan.gedung ? ` (${ruangan.gedung})` : ''}` : '-'],
                  ['Penanggung Jawab', item.penanggung_jawab || '-'],
                  ['Nilai Perolehan', formatRupiah(item.nilai_perolehan)],
                  ['Tahun / Tanggal', `${item.tahun_perolehan} · ${formatDateId(item.tanggal_perolehan)}`],
                  ['Sumber Dana', sumberDana ? `${sumberDana.kode_sumber_dana} — ${sumberDana.nama_sumber_dana}` : 'Tidak Diketahui'],
                  ['Kepemilikan', kepemilikan?.nama_kepemilikan || 'Tidak Diketahui'],
                  ['Status Inventaris', item.status_inventaris],
                  ['Verifikator Terakhir', item.tanggal_verifikasi ? `${verifier?.name || 'Admin'} (${formatDateId(item.tanggal_verifikasi)})` : 'Belum diverifikasi'],
                  ['Keterangan', item.keterangan || '-'],
                ].map(([label, val]) => (
                  <div key={label} className="py-2.5 flex items-start justify-between gap-4">
                    <dt className="text-slate-500 shrink-0">{label}</dt>
                    <dd className="text-slate-900 font-medium text-right break-words tabular-nums">
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>

              {canManage && (
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">Verifikasi Fisik Cepat</div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={verifCatatan}
                      onChange={(e) => setVerifCatatan(e.target.value)}
                      placeholder="Catatan pemeriksaan (opsional)"
                      className="flex-1 h-9 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleQuickVerify}
                      className="h-9 px-4 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Verifikasi
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'barcode' && (
            <div className="space-y-4">
              {units.length < item.jumlah && canManage && (
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-700">
                    Baru memiliki <strong>{units.length}</strong> dari <strong>{item.jumlah}</strong> barcode unit.
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGenerateBarcodes}
                    className="px-3 py-1.5 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Barcode className="w-3.5 h-3.5" />
                    Generate {item.jumlah - units.length} Unit
                  </button>
                </div>
              )}

              {units.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Barang ini menggunakan mode pelacakan <strong>kolektif</strong> tanpa barcode per unit.
                </div>
              ) : (
                <div className="space-y-3">
                  {units.map((u) => {
                    const isFocused = focusUnitId === u.id;
                    const snDraft = editingUnitSn[u.id] !== undefined ? editingUnitSn[u.id] : u.nomor_seri;
                    return (
                      <div
                        key={u.id}
                        className={`p-4 rounded-lg border transition-colors ${
                          isFocused ? 'border-[#4F39B8] bg-[#F3F1FC]/40' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="bg-white border border-slate-100 rounded p-1.5 inline-block self-start">
                            <BarcodeSvg value={u.kode_barcode} height={36} width={1.3} fontSize={10} />
                          </div>
                          <div className="text-xs text-slate-600 sm:text-right">
                            <div className="font-semibold text-slate-900">Unit #{u.nomor_urut}</div>
                            <div>{u.kondisi} · {u.status_fisik}</div>
                            <div className="mt-0.5 text-slate-500">
                              {u.tanggal_verifikasi
                                ? `Dicek ${formatDateId(u.tanggal_verifikasi)}`
                                : 'Belum diverifikasi'}
                            </div>
                          </div>
                        </div>

                        {canManage && (
                          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={snDraft}
                              onChange={(e) =>
                                setEditingUnitSn((prev) => ({ ...prev, [u.id]: e.target.value }))
                              }
                              onBlur={() => {
                                if (snDraft !== u.nomor_seri) {
                                  void handleUpdateUnit(u.id, { nomor_seri: snDraft });
                                }
                              }}
                              placeholder="No. seri fisik unit"
                              className="sm:col-span-5 h-8 px-2.5 rounded border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#4F39B8]"
                            />
                            <select
                              value={u.kondisi}
                              onChange={(e) =>
                                void handleUpdateUnit(u.id, {
                                  kondisi: e.target.value as KondisiBarang,
                                })
                              }
                              className="sm:col-span-3 h-8 px-2 rounded border border-slate-300 text-xs bg-white"
                            >
                              <option value="Baik">Baik</option>
                              <option value="Rusak Ringan">Rusak Ringan</option>
                              <option value="Rusak Berat">Rusak Berat</option>
                            </select>
                            <select
                              value={u.status_fisik}
                              onChange={(e) =>
                                void handleUpdateUnit(u.id, {
                                  status_fisik: e.target.value as StatusFisik,
                                })
                              }
                              className="sm:col-span-2 h-8 px-2 rounded border border-slate-300 text-xs bg-white"
                            >
                              <option value="Ada">Ada</option>
                              <option value="Hilang">Hilang</option>
                            </select>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUpdateUnit(u.id, { verifyNow: true })}
                              className="sm:col-span-2 h-8 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
                            >
                              Cek
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'foto' && (
            <div className="space-y-4">
              {canManage && (
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">Unggah Dokumentasi Foto</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={fotoJenis}
                      onChange={(e) => setFotoJenis(e.target.value as JenisFoto)}
                      className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="utama">Foto Utama Barang</option>
                      <option value="serial">Foto Nomor Seri</option>
                      <option value="kerusakan">Foto Bukti Kerusakan</option>
                    </select>
                    <input
                      type="text"
                      value={fotoKet}
                      onChange={(e) => setFotoKet(e.target.value)}
                      placeholder="Keterangan singkat"
                      className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    Pilih File Gambar (maks 3 MB)
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFotoChange}
                      className="sr-only"
                      disabled={busy}
                    />
                  </label>
                </div>
              )}

              {photos.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Belum ada dokumentasi foto untuk barang ini.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {photos.map((f) => (
                    <div key={f.id} className="rounded-lg border border-slate-200 overflow-hidden bg-white">
                      <img
                        src={f.file_path}
                        alt={f.keterangan || `Foto ${f.jenis}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-36 object-cover bg-slate-100"
                      />
                      <div className="p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 capitalize">{f.jenis}</div>
                          <div className="text-slate-500 truncate">{f.keterangan || formatDateId(f.created_at)}</div>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteFoto(f.id)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Hapus foto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'riwayat' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-2.5">
                  Riwayat Mutasi & Transaksi ({histories.length})
                </h3>
                {histories.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada riwayat transaksi.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {histories.map((h) => {
                      const rmOld = snapshot.ruangan.find((r) => r.id === h.ruangan_lama_id);
                      const rmNew = snapshot.ruangan.find((r) => r.id === h.ruangan_baru_id);
                      return (
                        <div key={h.id} className="p-3 text-xs space-y-0.5">
                          <div className="flex items-center justify-between font-medium text-slate-900">
                            <span className="inline-flex items-center gap-1.5">
                              <History className="w-3.5 h-3.5 text-slate-400" />
                              {h.jenis_transaksi}
                            </span>
                            <span className="text-slate-500 tabular-nums">{formatDateId(h.tanggal)}</span>
                          </div>
                          <div className="text-slate-600">
                            {rmOld?.nama_ruangan || '-'} → {rmNew?.nama_ruangan || '-'} · {h.jumlah} unit ({h.kondisi})
                          </div>
                          <div className="text-slate-500">
                            PJ: {h.pj_lama} → {h.pj_baru} {h.keterangan ? `· ${h.keterangan}` : ''}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-2.5">
                  Riwayat Verifikasi Fisik ({verifs.length})
                </h3>
                {verifs.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada riwayat verifikasi fisik.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {verifs.map((v) => {
                      const user = snapshot.users.find((u) => u.id === v.verified_by);
                      return (
                        <div key={v.id} className="p-3 text-xs space-y-0.5">
                          <div className="flex items-center justify-between font-medium text-slate-900">
                            <span>{v.kondisi} · {v.status_fisik}</span>
                            <span className="text-slate-500 tabular-nums">{formatDateId(v.tanggal)}</span>
                          </div>
                          <div className="text-slate-600">
                            {v.catatan || '-'} · oleh {user?.name || 'Petugas'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
