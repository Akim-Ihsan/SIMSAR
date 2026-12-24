import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Plus,
  Printer,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { api, downloadCsv } from '../lib/api';
import {
  KONDISI_STYLES,
  formatRupiah,
  getInventarisQualityIssues,
  type BootstrapSnapshot,
  type Inventaris,
  type UserAccount,
} from '../types/simsar';
import { ImportExcelModal } from './ImportExcelModal';

type ViewMode = 'table' | 'room' | 'category' | 'grid';

interface InventarisListViewProps {
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  initialRoomFilter?: number | null;
  onClearInitialRoomFilter?: () => void;
  onSelectItem: (itemId: number) => void;
  onOpenAdd: () => void;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onCreateBastWithItems: (itemIds: number[]) => void;
  onPrintBarcodeItems: (itemIds: number[]) => void;
}

export function InventarisListView({
  snapshot,
  currentUser,
  initialRoomFilter,
  onClearInitialRoomFilter,
  onSelectItem,
  onOpenAdd,
  onSnapshotUpdate,
  onNotify,
  onCreateBastWithItems,
  onPrintBarcodeItems,
}: InventarisListViewProps) {
  const canManage = currentUser.role === 'admin' || currentUser.role === 'operator';
  const [search, setSearch] = useState('');
  const [ruanganId, setRuanganId] = useState<string>('all');
  const [kategoriId, setKategoriId] = useState<string>('all');
  const [kondisi, setKondisi] = useState<string>('all');
  const [statusFisik, setStatusFisik] = useState<string>('all');
  const [verifFilter, setVerifFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'kode' | 'nama' | 'jumlah' | 'nilai'>('kode');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [excelBusy, setExcelBusy] = useState(false);

  useEffect(() => {
    if (initialRoomFilter) {
      setRuanganId(String(initialRoomFilter));
      onClearInitialRoomFilter?.();
    }
  }, [initialRoomFilter, onClearInitialRoomFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = snapshot.inventaris.filter((item) => {
      if (ruanganId !== 'all' && String(item.ruangan_id) !== ruanganId) return false;
      if (kategoriId !== 'all' && String(item.kategori_id) !== kategoriId) return false;
      if (kondisi !== 'all' && item.kondisi !== kondisi) return false;
      if (statusFisik !== 'all' && item.status_fisik !== statusFisik) return false;
      if (verifFilter === 'verified' && !item.tanggal_verifikasi) return false;
      if (verifFilter === 'unverified' && item.tanggal_verifikasi) return false;
      if (verifFilter === 'incomplete') {
        if (getInventarisQualityIssues(item, snapshot.inventaris_unit).length === 0) return false;
      }
      if (modeFilter !== 'all' && item.mode_pelacakan !== modeFilter) return false;
      if (q) {
        const room = snapshot.ruangan.find((r) => r.id === item.ruangan_id)?.nama_ruangan || '';
        const kat = snapshot.kategori.find((k) => k.id === item.kategori_id)?.nama_kategori || '';
        const hay = [
          item.kode_inventaris,
          item.nama_barang,
          item.merk,
          item.tipe_model,
          item.nomor_seri,
          item.penanggung_jawab,
          room,
          kat,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'nama') return a.nama_barang.localeCompare(b.nama_barang, 'id');
      if (sortBy === 'jumlah') return b.jumlah - a.jumlah;
      if (sortBy === 'nilai') return b.nilai_perolehan - a.nilai_perolehan;
      return b.kode_inventaris.localeCompare(a.kode_inventaris);
    });
  }, [
    snapshot.inventaris,
    snapshot.inventaris_unit,
    snapshot.ruangan,
    snapshot.kategori,
    search,
    ruanganId,
    kategoriId,
    kondisi,
    statusFisik,
    verifFilter,
    modeFilter,
    sortBy,
  ]);

  const hasActiveFilter =
    search.trim() !== '' ||
    ruanganId !== 'all' ||
    kategoriId !== 'all' ||
    kondisi !== 'all' ||
    statusFisik !== 'all' ||
    verifFilter !== 'all' ||
    modeFilter !== 'all';

  function resetFilters() {
    setSearch('');
    setRuanganId('all');
    setKategoriId('all');
    setKondisi('all');
    setStatusFisik('all');
    setVerifFilter('all');
    setModeFilter('all');
  }

  function toggleSelect(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAllVisible() {
    if (selectedIds.length === filtered.length && filtered.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((i) => i.id));
    }
  }

  async function handleBulkVerify() {
    if (selectedIds.length === 0) return;
    setBusy(true);
    try {
      const res = await api.verify({
        ids: selectedIds,
        catatan: 'Verifikasi massal dari Data Inventaris',
      });
      onSnapshotUpdate(res.snapshot);
      onNotify(`${res.verifiedCount} barang berhasil diverifikasi.`, 'success');
      setSelectedIds([]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal verifikasi massal.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleExportCsv(items: Inventaris[]) {
    const headers = [
      'Kode Inventaris',
      'Nama Barang',
      'Kategori',
      'Merk',
      'Tipe/Model',
      'No. Seri',
      'Mode Pelacakan',
      'Jumlah',
      'Baik',
      'Rusak Ringan',
      'Rusak Berat',
      'Kondisi Umum',
      'Status Fisik',
      'Status Inventaris',
      'Ruangan',
      'Penanggung Jawab',
      'Tahun',
      'Sumber Dana',
      'Kepemilikan',
      'Nilai Perolehan',
      'Tanggal Verifikasi',
    ];
    const rows = items.map((i) => [
      i.kode_inventaris,
      i.nama_barang,
      snapshot.kategori.find((k) => k.id === i.kategori_id)?.nama_kategori || '',
      i.merk,
      i.tipe_model,
      i.nomor_seri,
      i.mode_pelacakan,
      i.jumlah,
      i.jumlah_baik,
      i.jumlah_rusak_ringan,
      i.jumlah_rusak_berat,
      i.kondisi,
      i.status_fisik,
      i.status_inventaris,
      snapshot.ruangan.find((r) => r.id === i.ruangan_id)?.nama_ruangan || '',
      i.penanggung_jawab,
      i.tahun_perolehan,
      snapshot.sumber_dana.find((s) => s.id === i.sumber_dana_id)?.nama_sumber_dana || '',
      snapshot.kepemilikan.find((k) => k.id === i.kepemilikan_id)?.nama_kepemilikan || '',
      i.nilai_perolehan,
      i.tanggal_verifikasi || '',
    ]);
    downloadCsv(`simsar-inventaris-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    onNotify(`Berhasil mengekspor ${items.length} baris ke CSV.`, 'success');
  }

  const grouped = useMemo(() => {
    if (viewMode !== 'room' && viewMode !== 'category') return [];
    const map = new Map<string, Inventaris[]>();
    for (const item of filtered) {
      const key =
        viewMode === 'room'
          ? snapshot.ruangan.find((r) => r.id === item.ruangan_id)?.nama_ruangan || 'Tanpa Ruangan'
          : snapshot.kategori.find((k) => k.id === item.kategori_id)?.nama_kategori || 'Lainnya';
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
  }, [filtered, viewMode, snapshot.ruangan, snapshot.kategori]);

  const totalUnitsFiltered = filtered.reduce((acc, i) => acc + i.jumlah, 0);
  const totalValueFiltered = filtered.reduce((acc, i) => acc + i.nilai_perolehan, 0);

  return (
    <div className="space-y-5">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Manajemen Aset Sekolah</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Data Inventaris
          </h1>
          <p className="mt-1 text-sm text-violet-100/85 tabular-nums">
            Menampilkan <strong className="text-white">{filtered.length}</strong> jenis (
            {totalUnitsFiltered.toLocaleString('id-ID')} unit · {formatRupiah(totalValueFiltered)}).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={excelBusy}
            onClick={async () => {
              setExcelBusy(true);
              try {
                await api.downloadExportExcel('inventaris');
                onNotify('Data inventaris berhasil diekspor ke Excel (.xlsx).', 'success');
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
          <button
            type="button"
            onClick={() => handleExportCsv(filtered)}
            className="h-9 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          {canManage && (
            <>
              <button
                type="button"
                disabled={excelBusy}
                onClick={async () => {
                  setExcelBusy(true);
                  try {
                    await api.downloadImportTemplate('inventaris');
                    onNotify('Template Excel inventaris (dengan sheet Referensi Master) berhasil diunduh.', 'success');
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
                onClick={onOpenAdd}
                className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Barang
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="simsar-card p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5b21b6] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, nama barang, merk, nomor seri, atau PJ..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 bg-[#f6f8fd] focus:bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#5b21b6]/25 focus:border-[#5b21b6]"
            />
          </div>

          {/* Segmented view mode switcher */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#e6eaf6] shrink-0 self-start lg:self-auto">
            {(
              [
                ['table', 'Tabel', List],
                ['room', 'Per Ruangan', null],
                ['category', 'Per Kategori', null],
                ['grid', 'Kartu', LayoutGrid],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setViewMode(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === key
                    ? 'bg-[#5b21b6] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white/60 hover:text-[#1e1145]'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5" />}
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <select
            value={ruanganId}
            onChange={(e) => setRuanganId(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800"
          >
            <option value="all">Semua Ruangan</option>
            {snapshot.ruangan.map((r) => (
              <option key={r.id} value={String(r.id)}>
                {r.nama_ruangan}
              </option>
            ))}
          </select>

          <select
            value={kategoriId}
            onChange={(e) => setKategoriId(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800"
          >
            <option value="all">Semua Kategori</option>
            {snapshot.kategori.map((k) => (
              <option key={k.id} value={String(k.id)}>
                {k.nama_kategori}
              </option>
            ))}
          </select>

          <select
            value={kondisi}
            onChange={(e) => setKondisi(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800"
          >
            <option value="all">Semua Kondisi</option>
            <option value="Baik">Baik</option>
            <option value="Rusak Ringan">Rusak Ringan</option>
            <option value="Rusak Berat">Rusak Berat</option>
          </select>

          <select
            value={verifFilter}
            onChange={(e) => setVerifFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800"
          >
            <option value="all">Semua Status Data</option>
            <option value="unverified">Belum Diverifikasi</option>
            <option value="verified">Sudah Diverifikasi</option>
            <option value="incomplete">Data Belum Lengkap</option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800"
          >
            <option value="all">Semua Pelacakan</option>
            <option value="unit">Barcode Per Unit</option>
            <option value="kolektif">Kolektif</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'kode' | 'nama' | 'jumlah' | 'nilai')}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800"
          >
            <option value="kode">Urutkan: Kode Terbaru</option>
            <option value="nama">Urutkan: Nama A–Z</option>
            <option value="jumlah">Urutkan: Jumlah Terbanyak</option>
            <option value="nilai">Urutkan: Nilai Tertinggi</option>
          </select>
        </div>

        {hasActiveFilter && (
          <div className="flex items-center justify-between pt-1 text-xs">
            <span className="text-slate-500">Filter aktif diterapkan otomatis</span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[#4F39B8] font-medium hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" />
              Reset Filter
            </button>
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && canManage && (
        <div className="bg-[#231854] text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-medium tabular-nums">
            {selectedIds.length} barang dipilih
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={busy}
              onClick={handleBulkVerify}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Verifikasi Sekaligus
            </button>
            <button
              type="button"
              onClick={() => onCreateBastWithItems(selectedIds)}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Buat BAST
            </button>
            <button
              type="button"
              onClick={() => onPrintBarcodeItems(selectedIds)}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak Barcode
            </button>
            <button
              type="button"
              onClick={() =>
                handleExportCsv(snapshot.inventaris.filter((i) => selectedIds.includes(i.id)))
              }
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV Terpilih
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1.5 text-xs text-indigo-200 hover:text-white cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      {filtered.length === 0 ? (
        <div className="simsar-card p-10 text-center">
          <div className="text-sm font-bold text-slate-900">Tidak ada barang ditemukan</div>
          <p className="mt-1 text-xs text-slate-600">
            {snapshot.inventaris.length === 0
              ? 'Belum ada data inventaris yang tercatat. Klik "Tambah Barang" untuk memulai.'
              : 'Coba ubah kata kunci pencarian atau reset filter.'}
          </p>
        </div>
      ) : viewMode === 'table' ? (
        <div className="simsar-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="simsar-thead text-left text-xs font-semibold">
                  {canManage && (
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        checked={filtered.length > 0 && selectedIds.length === filtered.length}
                        onChange={toggleAllVisible}
                        aria-label="Pilih semua baris"
                        className="rounded border-violet-300 text-[#5b21b6] focus:ring-violet-300"
                      />
                    </th>
                  )}
                  <th className="py-3 px-3">Kode</th>
                  <th className="py-3 px-3">Nama Barang</th>
                  <th className="py-3 px-3">Ruangan</th>
                  <th className="py-3 px-3 text-right">Jml</th>
                  <th className="py-3 px-3">Kondisi</th>
                  <th className="py-3 px-3">Pelacakan</th>
                  <th className="py-3 px-3 text-right">Nilai</th>
                  <th className="py-3 px-4">Verifikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {filtered.map((item) => {
                  const room = snapshot.ruangan.find((r) => r.id === item.ruangan_id);
                  const kat = snapshot.kategori.find((k) => k.id === item.kategori_id);
                  const style = KONDISI_STYLES[item.kondisi];
                  const unitCount = snapshot.inventaris_unit.filter(
                    (u) => u.inventaris_id === item.id
                  ).length;
                  const issues = getInventarisQualityIssues(item, snapshot.inventaris_unit);
                  const checked = selectedIds.includes(item.id);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectItem(item.id)}
                      className={`cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#ede9fe]'
                          : 'even:bg-[#f6f8fd] hover:bg-[#ede9fe]/60'
                      }`}
                    >
                      {canManage && (
                        <td
                          className="py-3 pl-4 pr-2"
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(item.id)}
                            aria-label={`Pilih ${item.nama_barang}`}
                            className="rounded border-slate-300 text-[#4F39B8] focus:ring-[#4F39B8]"
                          />
                        </td>
                      )}
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {item.kode_inventaris}
                      </td>
                      <td className="py-3 px-3 min-w-[220px]">
                        <div className="font-medium text-slate-900 leading-snug">
                          {item.nama_barang}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate max-w-[300px]">
                          {[item.merk, kat?.nama_kategori].filter(Boolean).join(' · ')}
                          {issues.length > 0 && (
                            <span className="text-amber-700"> · {issues.length} kurang lengkap</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        <div>{room?.nama_ruangan || '-'}</div>
                        <div className="text-xs text-slate-400">{item.penanggung_jawab || 'Tanpa PJ'}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {item.jumlah}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className={`text-xs font-medium ${style.text}`}>{item.kondisi}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          B:{item.jumlah_baik} RR:{item.jumlah_rusak_ringan} RB:{item.jumlah_rusak_berat}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap font-mono tabular-nums">
                        {item.mode_pelacakan === 'unit' ? `${unitCount}/${item.jumlah} barcode` : 'Kolektif'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                        {formatRupiah(item.nilai_perolehan)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {item.tanggal_verifikasi ? (
                          <span className="text-emerald-700 font-medium">Sudah</span>
                        ) : (
                          <span className="text-amber-700 font-medium">Belum</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const room = snapshot.ruangan.find((r) => r.id === item.ruangan_id);
            const kat = snapshot.kategori.find((k) => k.id === item.kategori_id);
            const style = KONDISI_STYLES[item.kondisi];
            const foto = snapshot.inventaris_foto.find((f) => f.inventaris_id === item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem(item.id)}
                className="simsar-card hover:border-[#6d28d9]/50 hover:-translate-y-0.5 overflow-hidden text-left flex flex-col cursor-pointer transition-all"
              >
                {foto && (
                  <img
                    src={foto.file_path}
                    alt={item.nama_barang}
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover bg-slate-100"
                  />
                )}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono font-semibold text-[#5b21b6]">
                      {item.kode_inventaris} · {kat?.kode_kategori || '-'}
                    </div>
                    <div className="mt-1 font-display font-bold text-slate-900 leading-snug">
                      {item.nama_barang}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      {[item.merk, item.tipe_model].filter(Boolean).join(' · ') || 'Spesifikasi belum diisi'}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between text-xs">
                    <span className="text-slate-700 font-medium truncate pr-2">{room?.nama_ruangan || '-'}</span>
                    <span className={`font-semibold shrink-0 tabular-nums ${style.text}`}>
                      {item.jumlah} unit · {item.kondisi}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map(([groupName, items]) => {
            const sumUnits = items.reduce((a, b) => a + b.jumlah, 0);
            const sumValue = items.reduce((a, b) => a + b.nilai_perolehan, 0);
            return (
              <div key={groupName} className="simsar-card overflow-hidden">
                <div className="px-5 py-3 simsar-thead flex items-center justify-between gap-3">
                  <div className="font-display font-bold text-sm text-white">{groupName}</div>
                  <div className="text-xs text-violet-200 font-mono tabular-nums">
                    {items.length} jenis · {sumUnits} unit · {formatRupiah(sumValue)}
                  </div>
                </div>
                <div className="divide-y divide-slate-200/70">
                  {items.map((item) => {
                    const style = KONDISI_STYLES[item.kondisi];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectItem(item.id)}
                        className="w-full px-5 py-3 hover:bg-slate-50 flex items-center justify-between gap-4 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {item.nama_barang}
                          </div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono">{item.kode_inventaris}</span> ·{' '}
                            {item.penanggung_jawab || 'Tanpa PJ'}
                          </div>
                        </div>
                        <div className="text-right shrink-0 text-xs tabular-nums">
                          <div className="font-mono font-semibold text-slate-900">
                            {item.jumlah} unit
                          </div>
                          <div className={style.text}>{item.kondisi}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {importOpen && (
        <ImportExcelModal
          target="inventaris"
          title="Data Inventaris"
          onClose={() => setImportOpen(false)}
          onSnapshotUpdate={onSnapshotUpdate}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
