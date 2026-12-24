import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Check, FileText, Loader2, X } from 'lucide-react';
import { api, type ScanNotaResponse, type ScannedNotaItem } from '../lib/api';
import {
  computeKondisi,
  formatRupiah,
  type BootstrapSnapshot,
  type Inventaris,
  type ModePelacakan,
  type StatusFisik,
  type StatusInventaris,
} from '../types/simsar';

interface InventarisFormModalProps {
  open: boolean;
  onClose: () => void;
  snapshot: BootstrapSnapshot;
  editingItem?: Inventaris | null;
  onSaved: (snapshot: BootstrapSnapshot, savedId: number) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function InventarisFormModal({
  open,
  onClose,
  snapshot,
  editingItem,
  onSaved,
  onNotify,
}: InventarisFormModalProps) {
  const activeRooms = snapshot.ruangan.filter((r) => r.aktif);
  const activeCategories = snapshot.kategori.filter((k) => k.aktif);
  const activeFunds = snapshot.sumber_dana.filter((s) => s.aktif);
  const activeOwnerships = snapshot.kepemilikan.filter((k) => k.aktif);

  const [namaBarang, setNamaBarang] = useState('');
  const [kategoriId, setKategoriId] = useState<number>(activeCategories[0]?.id || 1);
  const [merk, setMerk] = useState('');
  const [tipeModel, setTipeModel] = useState('');
  const [nomorSeri, setNomorSeri] = useState('');
  const [jumlah, setJumlah] = useState(1);
  const [jumlahRusakRingan, setJumlahRusakRingan] = useState(0);
  const [jumlahRusakBerat, setJumlahRusakBerat] = useState(0);
  const [ruanganId, setRuanganId] = useState<number>(activeRooms[0]?.id || 1);
  const [penanggungJawab, setPenanggungJawab] = useState('');
  const [tahunPerolehan, setTahunPerolehan] = useState(new Date().getFullYear());
  const [tanggalPerolehan, setTanggalPerolehan] = useState(new Date().toISOString().slice(0, 10));
  const [sumberDanaId, setSumberDanaId] = useState<string>(String(activeFunds[0]?.id || ''));
  const [nilaiPerolehan, setNilaiPerolehan] = useState(0);
  const [kepemilikanId, setKepemilikanId] = useState<string>(String(activeOwnerships[0]?.id || ''));
  const [statusFisik, setStatusFisik] = useState<StatusFisik>('Ada');
  const [statusInventaris, setStatusInventaris] = useState<StatusInventaris>('Aktif');
  const [modePelacakan, setModePelacakan] = useState<ModePelacakan>('unit');
  const [keterangan, setKeterangan] = useState('');
  const [saving, setSaving] = useState(false);

  // Scan Nota Otomatis state
  const [scanPreview, setScanPreview] = useState<string | null>(null);
  const [scanFileName, setScanFileName] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState<ScanNotaResponse | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [attachReceipt, setAttachReceipt] = useState(true);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setNamaBarang(editingItem.nama_barang);
      setKategoriId(editingItem.kategori_id);
      setMerk(editingItem.merk);
      setTipeModel(editingItem.tipe_model);
      setNomorSeri(editingItem.nomor_seri);
      setJumlah(editingItem.jumlah);
      setJumlahRusakRingan(editingItem.jumlah_rusak_ringan);
      setJumlahRusakBerat(editingItem.jumlah_rusak_berat);
      setRuanganId(editingItem.ruangan_id);
      setPenanggungJawab(editingItem.penanggung_jawab);
      setTahunPerolehan(editingItem.tahun_perolehan);
      setTanggalPerolehan(editingItem.tanggal_perolehan);
      setSumberDanaId(editingItem.sumber_dana_id ? String(editingItem.sumber_dana_id) : '');
      setNilaiPerolehan(editingItem.nilai_perolehan);
      setKepemilikanId(editingItem.kepemilikan_id ? String(editingItem.kepemilikan_id) : '');
      setStatusFisik(editingItem.status_fisik);
      setStatusInventaris(editingItem.status_inventaris);
      setModePelacakan(editingItem.mode_pelacakan);
      setKeterangan(editingItem.keterangan);
    } else {
      setNamaBarang('');
      setKategoriId(activeCategories[0]?.id || 1);
      setMerk('');
      setTipeModel('');
      setNomorSeri('');
      setJumlah(1);
      setJumlahRusakRingan(0);
      setJumlahRusakBerat(0);
      setRuanganId(activeRooms[0]?.id || 1);
      setPenanggungJawab(activeRooms[0]?.penanggung_jawab || '');
      setTahunPerolehan(new Date().getFullYear());
      setTanggalPerolehan(new Date().toISOString().slice(0, 10));
      setSumberDanaId(activeFunds[0] ? String(activeFunds[0].id) : '');
      setNilaiPerolehan(0);
      setKepemilikanId(activeOwnerships[0] ? String(activeOwnerships[0].id) : '');
      setStatusFisik('Ada');
      setStatusInventaris('Aktif');
      setModePelacakan('unit');
      setKeterangan('');
    }
    setScanPreview(null);
    setScanFileName('');
    setScanError('');
    setScanResult(null);
    setAttachReceipt(true);
  }, [open, editingItem]);

  function clearScan() {
    setScanPreview(null);
    setScanFileName('');
    setScanError('');
    setScanResult(null);
  }

  function updateScannedRow(idx: number, patch: Partial<ScannedNotaItem>) {
    setScanResult((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
          }
        : prev
    );
  }

  function removeScannedRow(idx: number) {
    setScanResult((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.filter((_, i) => i !== idx),
          }
        : prev
    );
  }

  async function maybeAttachReceiptPhoto(
    itemId: number,
    metaLabel: string,
    currentSnap: BootstrapSnapshot
  ): Promise<BootstrapSnapshot> {
    if (!attachReceipt || !scanPreview || editingItem) return currentSnap;
    if (scanPreview.startsWith('data:application/pdf')) return currentSnap;
    const base64Part = scanPreview.split(',')[1] || '';
    const approxBytes = Math.floor((base64Part.length * 3) / 4);
    if (approxBytes > 3 * 1024 * 1024) return currentSnap;
    try {
      const uploaded = await api.uploadFoto(itemId, {
        jenis: 'utama',
        keterangan: metaLabel || 'Bukti nota pembelian',
        dataUrl: scanPreview,
      });
      return uploaded.snapshot;
    } catch {
      return currentSnap;
    }
  }

  function applyScannedItem(item: ScannedNotaItem, meta: ScanNotaResponse) {
    setNamaBarang(item.nama_barang);
    const matchedKat = snapshot.kategori.find(
      (k) => k.kode_kategori.toUpperCase() === item.kategori_kode.toUpperCase()
    );
    if (matchedKat) setKategoriId(matchedKat.id);
    if (item.merk) setMerk(item.merk);
    if (item.tipe_model) setTipeModel(item.tipe_model);
    if (item.nomor_seri) setNomorSeri(item.nomor_seri);
    setJumlah(Math.max(1, item.jumlah || 1));
    setJumlahRusakRingan(0);
    setJumlahRusakBerat(0);
    if (item.harga_total > 0) setNilaiPerolehan(item.harga_total);
    if (meta.tanggal_pembelian && /^\d{4}-\d{2}-\d{2}$/.test(meta.tanggal_pembelian)) {
      setTanggalPerolehan(meta.tanggal_pembelian);
      const yr = Number(meta.tanggal_pembelian.slice(0, 4));
      if (yr >= 1980 && yr <= 2100) setTahunPerolehan(yr);
    }
    const notes = [
      meta.toko ? `Vendor: ${meta.toko}` : '',
      meta.nomor_nota ? `No. Nota: ${meta.nomor_nota}` : '',
      item.catatan || '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (notes) setKeterangan(notes);
  }

  async function handleReceiptFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const isPdfFile = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isImageFile =
      ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type) ||
      /\.(png|jpe?g|webp)$/.test(lowerName);
    if (!isPdfFile && !isImageFile) {
      setScanError('Format file nota harus PNG, JPEG, WEBP, atau PDF.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setScanError('Ukuran file nota maksimal 6 MB.');
      return;
    }
    setScanError('');
    setScanResult(null);
    setScanFileName(file.name);

    const reader = new FileReader();
    reader.onload = async () => {
      let dataUrl = String(reader.result || '');
      if (isPdfFile && !dataUrl.startsWith('data:application/pdf;base64,')) {
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx !== -1) {
          dataUrl = `data:application/pdf;base64,${dataUrl.slice(commaIdx + 1)}`;
        }
      }
      setScanPreview(dataUrl);
      setScanning(true);
      try {
        const result = await api.scanNota(dataUrl);
        setScanResult(result);
        if (result.items.length === 1) {
          applyScannedItem(result.items[0], result);
          onNotify('Nota terbaca dan form terisi otomatis. Periksa kembali sebelum menyimpan.', 'success');
        } else if (result.items.length > 1) {
          applyScannedItem(result.items[0], result);
          onNotify(
            `Terdeteksi ${result.items.length} barang di nota. Pilih baris atau simpan semua sekaligus.`,
            'success'
          );
        } else {
          setScanError('Tidak ada daftar barang yang terbaca. Pastikan foto atau dokumen PDF jelas.');
        }
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Gagal membaca file nota.');
      } finally {
        setScanning(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveAllScanned() {
    if (!scanResult || scanResult.items.length === 0) return;
    setBulkSaving(true);
    try {
      let latestSnapshot = snapshot;
      let lastSavedId = 0;
      const tgl =
        scanResult.tanggal_pembelian && /^\d{4}-\d{2}-\d{2}$/.test(scanResult.tanggal_pembelian)
          ? scanResult.tanggal_pembelian
          : tanggalPerolehan;
      const thn = Number(tgl.slice(0, 4)) || tahunPerolehan;
      for (const item of scanResult.items) {
        const matchedKat =
          snapshot.kategori.find(
            (k) => k.kode_kategori.toUpperCase() === item.kategori_kode.toUpperCase()
          )?.id || kategoriId;
        const notes = [
          scanResult.toko ? `Vendor: ${scanResult.toko}` : '',
          scanResult.nomor_nota ? `No. Nota: ${scanResult.nomor_nota}` : '',
          item.catatan || '',
        ]
          .filter(Boolean)
          .join(' · ');
        const res = await api.createInventaris({
          nama_barang: item.nama_barang,
          kategori_id: matchedKat,
          merk: item.merk,
          tipe_model: item.tipe_model,
          nomor_seri: item.nomor_seri,
          jumlah: item.jumlah,
          jumlah_baik: item.jumlah,
          jumlah_rusak_ringan: 0,
          jumlah_rusak_berat: 0,
          ruangan_id: Number(ruanganId),
          penanggung_jawab: penanggungJawab.trim(),
          tahun_perolehan: thn,
          tanggal_perolehan: tgl,
          sumber_dana_id: sumberDanaId ? Number(sumberDanaId) : null,
          nilai_perolehan: item.harga_total,
          kepemilikan_id: kepemilikanId ? Number(kepemilikanId) : null,
          status_fisik: 'Ada',
          status_inventaris: 'Aktif',
          mode_pelacakan: modePelacakan,
          keterangan: notes,
        });
        latestSnapshot = res.snapshot;
        lastSavedId = res.item.id;
        // Attach receipt photo once on the first item to keep storage clean
        if (lastSavedId && scanResult.items[0] === item) {
          latestSnapshot = await maybeAttachReceiptPhoto(
            lastSavedId,
            [scanResult.toko ? `Nota ${scanResult.toko}` : 'Bukti nota', scanResult.nomor_nota]
              .filter(Boolean)
              .join(' · '),
            latestSnapshot
          );
        }
      }
      onNotify(
        `${scanResult.items.length} barang dari nota berhasil ditambahkan ke inventaris.`,
        'success'
      );
      onSaved(latestSnapshot, lastSavedId);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan seluruh barang dari nota.', 'error');
    } finally {
      setBulkSaving(false);
    }
  }

  if (!open) return null;

  const clampedRb = Math.max(0, Math.min(jumlah, jumlahRusakBerat));
  const clampedRr = Math.max(0, Math.min(jumlah - clampedRb, jumlahRusakRingan));
  const jumlahBaik = Math.max(0, jumlah - clampedRr - clampedRb);
  const autoKondisi = computeKondisi(clampedRr, clampedRb);

  const selectedDana = snapshot.sumber_dana.find((s) => String(s.id) === sumberDanaId);
  const previewSeq = snapshot.barcode_sequences.find(
    (s) => s.key === `${selectedDana?.kode_sumber_dana || 'TDK'}-${tahunPerolehan}`
  );
  const previewCode = `${selectedDana?.kode_sumber_dana || 'TDK'}-${tahunPerolehan}-INV-${String(
    (previewSeq?.last_number || 0) + 1
  ).padStart(5, '0')}`;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        nama_barang: namaBarang.trim(),
        kategori_id: Number(kategoriId),
        merk: merk.trim(),
        tipe_model: tipeModel.trim(),
        nomor_seri: nomorSeri.trim(),
        jumlah: Number(jumlah),
        jumlah_baik: jumlahBaik,
        jumlah_rusak_ringan: clampedRr,
        jumlah_rusak_berat: clampedRb,
        ruangan_id: Number(ruanganId),
        penanggung_jawab: penanggungJawab.trim(),
        tahun_perolehan: Number(tahunPerolehan),
        tanggal_perolehan: tanggalPerolehan,
        sumber_dana_id: sumberDanaId ? Number(sumberDanaId) : null,
        nilai_perolehan: Number(nilaiPerolehan) || 0,
        kepemilikan_id: kepemilikanId ? Number(kepemilikanId) : null,
        status_fisik: statusFisik,
        status_inventaris: statusInventaris,
        mode_pelacakan: modePelacakan,
        keterangan: keterangan.trim(),
      };
      const res = editingItem
        ? await api.updateInventaris(editingItem.id, payload)
        : await api.createInventaris(payload);
      let nextSnapshot = res.snapshot;
      if (!editingItem && scanPreview && attachReceipt) {
        const label = [scanResult?.toko ? `Nota ${scanResult.toko}` : 'Bukti nota', scanResult?.nomor_nota]
          .filter(Boolean)
          .join(' · ');
        nextSnapshot = await maybeAttachReceiptPhoto(res.item.id, label, nextSnapshot);
      }
      onNotify(
        editingItem
          ? 'Perubahan data inventaris tersimpan.'
          : modePelacakan === 'unit'
            ? `Barang ditambahkan beserta ${jumlah} kode barcode Code 128.`
            : 'Barang kolektif berhasil ditambahkan.',
        'success'
      );
      onSaved(nextSnapshot, res.item.id);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end animate-backdrop no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col animate-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 simsar-hero text-white flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold">
              {editingItem ? 'Edit Data Inventaris' : 'Tambah Barang Inventaris'}
            </h2>
            <p className="text-xs text-violet-200/90 mt-0.5">
              {editingItem ? editingItem.kode_inventaris : 'Kondisi umum dihitung otomatis dari rincian jumlah.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-violet-100 hover:bg-white/15 hover:text-white cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Scan Nota Otomatis (Add mode) */}
          {!editingItem && (
            <section className="rounded-xl border border-[#6d28d9]/30 bg-gradient-to-br from-[#f3efff] to-[#edf4ff] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#2b1463]">Scan Nota Otomatis</h3>
                  <p className="mt-0.5 text-xs text-slate-700 leading-relaxed">
                    Unggah foto atau dokumen PDF nota, kuitansi, atau faktur. Data barang dibaca
                    otomatis dan dapat diperiksa atau diedit sebelum disimpan.
                  </p>
                </div>
                {scanPreview &&
                  (scanPreview.startsWith('data:application/pdf') ? (
                    <div
                      className="w-12 h-12 rounded-lg border border-[#4F39B8]/25 bg-white flex flex-col items-center justify-center shrink-0 text-[#4F39B8]"
                      title="Dokumen PDF"
                    >
                      <FileText className="w-5 h-5" />
                      <span className="text-[9px] font-bold leading-none mt-0.5">PDF</span>
                    </div>
                  ) : (
                    <img
                      src={scanPreview}
                      alt="Pratinjau nota"
                      className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                    />
                  ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="h-9 px-3.5 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  {scanning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{scanning ? 'Membaca nota...' : 'Pilih Foto / PDF Nota'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                    onChange={handleReceiptFileChange}
                    disabled={scanning || bulkSaving}
                    className="sr-only"
                  />
                </label>
                <span className="text-xs text-slate-500 truncate max-w-[260px]">
                  {scanFileName || 'Belum ada file (PNG/JPEG/WEBP/PDF, maks. 6 MB)'}
                </span>
                {(scanPreview || scanError) && !scanning && (
                  <button
                    type="button"
                    onClick={clearScan}
                    className="text-xs text-slate-500 hover:text-slate-900 underline cursor-pointer ml-auto"
                  >
                    Hapus
                  </button>
                )}
              </div>

              {scanError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {scanError}
                </div>
              )}

              {scanResult && scanResult.items.length > 0 && (
                <div className="pt-2.5 border-t border-[#4F39B8]/15 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                    <span>
                      <strong>{scanResult.items.length} barang terdeteksi</strong>
                      {scanResult.toko ? ` · ${scanResult.toko}` : ''}
                      {scanResult.tanggal_pembelian ? ` · ${scanResult.tanggal_pembelian}` : ''}
                    </span>
                    {scanResult.items.length > 1 && (
                      <button
                        type="button"
                        disabled={bulkSaving}
                        onClick={() => void handleSaveAllScanned()}
                        className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        {bulkSaving
                          ? 'Menyimpan...'
                          : `Simpan Semua (${scanResult.items.length})`}
                      </button>
                    )}
                  </div>

                  {scanResult.items.length > 1 && (
                    <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg overflow-hidden">
                      {scanResult.items.map((item, idx) => (
                        <div key={idx} className="p-2.5 space-y-2 text-xs">
                          <div className="grid grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={item.nama_barang}
                              onChange={(e) =>
                                updateScannedRow(idx, { nama_barang: e.target.value })
                              }
                              aria-label="Nama barang hasil scan"
                              className="col-span-12 sm:col-span-5 h-8 px-2 rounded border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#4F39B8]"
                            />
                            <input
                              type="number"
                              min={1}
                              value={item.jumlah}
                              onChange={(e) =>
                                updateScannedRow(idx, {
                                  jumlah: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              aria-label="Jumlah hasil scan"
                              className="col-span-3 sm:col-span-2 h-8 px-2 rounded border border-slate-200 text-xs font-mono tabular-nums"
                            />
                            <input
                              type="number"
                              min={0}
                              value={item.harga_total}
                              onChange={(e) =>
                                updateScannedRow(idx, {
                                  harga_total: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              aria-label="Total harga hasil scan"
                              className="col-span-5 sm:col-span-3 h-8 px-2 rounded border border-slate-200 text-xs font-mono tabular-nums"
                            />
                            <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  applyScannedItem(item, scanResult);
                                  onNotify(`"${item.nama_barang}" dimasukkan ke form.`, 'success');
                                }}
                                title="Pakai di form"
                                className="px-2 h-8 rounded border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                Pakai
                              </button>
                              <button
                                type="button"
                                onClick={() => removeScannedRow(idx)}
                                title="Hapus baris"
                                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>
                              Kategori: <strong className="font-mono">{item.kategori_kode}</strong>
                              {item.merk ? ` · ${item.merk}` : ''}
                              {item.harga_total === 0 && (
                                <span className="text-amber-700"> · Harga belum terbaca</span>
                              )}
                            </span>
                            <span className="font-mono tabular-nums">{formatRupiah(item.harga_total)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {!scanPreview?.startsWith('data:application/pdf') ? (
                    <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={attachReceipt}
                        onChange={(e) => setAttachReceipt(e.target.checked)}
                        className="rounded border-slate-300 text-[#4F39B8]"
                      />
                      <span>Lampirkan foto nota sebagai bukti dokumentasi barang (maks. 3 MB)</span>
                    </label>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Lampiran otomatis galeri foto hanya tersedia untuk file gambar (PNG/JPEG/WEBP).
                    </p>
                  )}

                  {scanResult.catatan_umum && (
                    <div className="text-[11px] text-amber-800">{scanResult.catatan_umum}</div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Identitas */}
          <section className="space-y-3.5">
            <h3 className="text-xs font-semibold text-slate-500">1. Identitas & Klasifikasi</h3>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Nama Barang <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={namaBarang}
                onChange={(e) => setNamaBarang(e.target.value)}
                placeholder="Contoh: Laptop Praktik Siswa / Proyektor XGA"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Kategori <span className="text-red-600">*</span>
                </label>
                <select
                  value={kategoriId}
                  onChange={(e) => setKategoriId(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                >
                  {snapshot.kategori.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.kode_kategori} — {k.nama_kategori}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Merk</label>
                <input
                  type="text"
                  value={merk}
                  onChange={(e) => setMerk(e.target.value)}
                  placeholder="Contoh: Acer, Epson, Ruijie"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Tipe / Model / Spesifikasi</label>
                <input
                  type="text"
                  value={tipeModel}
                  onChange={(e) => setTipeModel(e.target.value)}
                  placeholder="Contoh: TravelMate P214-53, RAM 8 GB"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nomor Seri (Induk)</label>
                <input
                  type="text"
                  value={nomorSeri}
                  onChange={(e) => setNomorSeri(e.target.value)}
                  placeholder="Opsional untuk barang >1 unit"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
            </div>
          </section>

          {/* Pelacakan Barcode */}
          <section className="pt-5 border-t border-slate-200 space-y-3">
            <h3 className="text-xs font-semibold text-slate-500">2. Mode Pelacakan Unit & Barcode Code 128</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setModePelacakan('unit')}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  modePelacakan === 'unit'
                    ? 'border-[#5b21b6] bg-[#ede9fe]/80 ring-1 ring-[#5b21b6]/30'
                    : 'border-slate-200 bg-[#f6f8fd] hover:bg-slate-100'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">Per Unit (Barcode Unik)</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Cocok untuk laptop, PC, proyektor, printer, atau perangkat jaringan.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setModePelacakan('kolektif')}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  modePelacakan === 'kolektif'
                    ? 'border-[#5b21b6] bg-[#ede9fe]/80 ring-1 ring-[#5b21b6]/30'
                    : 'border-slate-200 bg-[#f6f8fd] hover:bg-slate-100'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">Kolektif (Kuantitas)</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Cocok untuk meja, kursi, buku, atau barang jumlah besar non-serial.
                </div>
              </button>
            </div>
            {modePelacakan === 'unit' && !editingItem && (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
                <span>Format kode barcode unit berikutnya</span>
                <span className="font-mono font-semibold text-slate-900">{previewCode}</span>
              </div>
            )}
          </section>

          {/* Jumlah & Kondisi */}
          <section className="pt-5 border-t border-slate-200 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-500">3. Jumlah & Kondisi Fisik</h3>
              <span className="text-xs text-slate-600">
                Kondisi otomatis:{' '}
                <strong
                  className={
                    autoKondisi === 'Rusak Berat'
                      ? 'text-red-700'
                      : autoKondisi === 'Rusak Ringan'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }
                >
                  {autoKondisi}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jumlah Total *</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={jumlah}
                  onChange={(e) => setJumlah(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-emerald-700 mb-1">Baik (otomatis)</label>
                <input
                  type="number"
                  readOnly
                  value={jumlahBaik}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm font-mono tabular-nums text-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-amber-700 mb-1">Rusak Ringan</label>
                <input
                  type="number"
                  min={0}
                  max={jumlah}
                  value={clampedRr}
                  onChange={(e) => setJumlahRusakRingan(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-red-700 mb-1">Rusak Berat</label>
                <input
                  type="number"
                  min={0}
                  max={jumlah}
                  value={clampedRb}
                  onChange={(e) => setJumlahRusakBerat(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Status Fisik</label>
                <select
                  value={statusFisik}
                  onChange={(e) => setStatusFisik(e.target.value as StatusFisik)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                >
                  <option value="Ada">Ada</option>
                  <option value="Hilang">Hilang</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Status Inventaris</label>
                <select
                  value={statusInventaris}
                  onChange={(e) => setStatusInventaris(e.target.value as StatusInventaris)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                  <option value="Dihapuskan">Dihapuskan</option>
                </select>
              </div>
            </div>
          </section>

          {/* Lokasi & Perolehan */}
          <section className="pt-5 border-t border-slate-200 space-y-3.5">
            <h3 className="text-xs font-semibold text-slate-500">4. Lokasi & Informasi Perolehan</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Ruangan <span className="text-red-600">*</span>
                </label>
                <select
                  value={ruanganId}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setRuanganId(nextId);
                    const rm = snapshot.ruangan.find((r) => r.id === nextId);
                    if (!penanggungJawab && rm?.penanggung_jawab) {
                      setPenanggungJawab(rm.penanggung_jawab);
                    }
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                >
                  {snapshot.ruangan.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.kode_ruangan} — {r.nama_ruangan}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Penanggung Jawab</label>
                <input
                  type="text"
                  value={penanggungJawab}
                  onChange={(e) => setPenanggungJawab(e.target.value)}
                  placeholder="Nama pengelola / penanggung jawab"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Tahun Perolehan</label>
                <input
                  type="number"
                  min={1980}
                  max={2100}
                  required
                  value={tahunPerolehan}
                  onChange={(e) => setTahunPerolehan(Number(e.target.value) || new Date().getFullYear())}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Tanggal Perolehan</label>
                <input
                  type="date"
                  value={tanggalPerolehan}
                  onChange={(e) => setTanggalPerolehan(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nilai Perolehan (Rp)</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={nilaiPerolehan}
                  onChange={(e) => setNilaiPerolehan(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Sumber Dana</label>
                <select
                  value={sumberDanaId}
                  onChange={(e) => setSumberDanaId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                >
                  <option value="">Tidak Diketahui</option>
                  {snapshot.sumber_dana.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.kode_sumber_dana} — {s.nama_sumber_dana}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Kepemilikan</label>
                <select
                  value={kepemilikanId}
                  onChange={(e) => setKepemilikanId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
                >
                  <option value="">Belum Ditentukan</option>
                  {snapshot.kepemilikan.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama_kepemilikan}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Keterangan</label>
              <textarea
                rows={2}
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Catatan pengadaan, kondisi khusus, atau lokasi detail rak/meja"
                className="w-full p-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F39B8]/25 focus:border-[#4F39B8]"
              />
            </div>
          </section>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5 sticky bottom-0 bg-white py-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] disabled:opacity-60 text-sm font-semibold text-white cursor-pointer"
            >
              {saving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Inventaris'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
