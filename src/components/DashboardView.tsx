import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Building2,
  CheckSquare,
  FileBarChart2,
  Package,
  Plus,
  SearchCheck,
} from 'lucide-react';
import {
  KONDISI_STYLES,
  formatRupiah,
  getInventarisQualityIssues,
  type BootstrapSnapshot,
  type UserAccount,
} from '../types/simsar';
import type { NavPage } from './CommandPalette';

interface DashboardViewProps {
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  onNavigate: (page: NavPage) => void;
  onOpenAdd: () => void;
  onSelectItem: (itemId: number) => void;
  onLoadSampleData: () => void;
  loadingSample: boolean;
}

export function DashboardView({
  snapshot,
  currentUser,
  onNavigate,
  onOpenAdd,
  onSelectItem,
  onLoadSampleData,
  loadingSample,
}: DashboardViewProps) {
  const { stats } = snapshot;
  const canManage = currentUser.role === 'admin' || currentUser.role === 'operator';
  const activeItems = useMemo(
    () => snapshot.inventaris.filter((i) => i.status_inventaris === 'Aktif'),
    [snapshot.inventaris]
  );

  const kategoriChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of activeItems) {
      const kat =
        snapshot.kategori.find((k) => k.id === item.kategori_id)?.nama_kategori || 'Lainnya';
      map.set(kat, (map.get(kat) || 0) + item.jumlah);
    }
    return Array.from(map.entries())
      .map(([name, unit]) => ({ name, unit }))
      .sort((a, b) => b.unit - a.unit)
      .slice(0, 6);
  }, [activeItems, snapshot.kategori]);

  const ruanganChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of activeItems) {
      const rm =
        snapshot.ruangan.find((r) => r.id === item.ruangan_id)?.nama_ruangan || 'Lainnya';
      map.set(rm, (map.get(rm) || 0) + item.jumlah);
    }
    return Array.from(map.entries())
      .map(([name, unit]) => ({ name, unit }))
      .sort((a, b) => b.unit - a.unit)
      .slice(0, 6);
  }, [activeItems, snapshot.ruangan]);

  const topSumberDana = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of activeItems) {
      const sd =
        snapshot.sumber_dana.find((s) => s.id === item.sumber_dana_id)?.nama_sumber_dana ||
        'Tidak Diketahui';
      map.set(sd, (map.get(sd) || 0) + item.nilai_perolehan);
    }
    return Array.from(map.entries())
      .map(([name, nilai]) => ({ name, nilai }))
      .sort((a, b) => b.nilai - a.nilai)
      .slice(0, 3);
  }, [activeItems, snapshot.sumber_dana]);

  const recentItems = useMemo(() => activeItems.slice(0, 6), [activeItems]);

  const qualityAttention = useMemo(() => {
    return activeItems
      .map((item) => ({
        item,
        issues: getInventarisQualityIssues(item, snapshot.inventaris_unit),
      }))
      .filter((x) => x.issues.length > 0)
      .slice(0, 5);
  }, [activeItems, snapshot.inventaris_unit]);

  const pctVerified = stats.totalJenis
    ? Math.round((stats.sudahVerifikasi / stats.totalJenis) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan kondisi dan data inventaris SMK Negeri 1 Geger.
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          Terverifikasi{' '}
          <span className="font-mono font-semibold text-slate-900">
            {stats.sudahVerifikasi}/{stats.totalJenis}
          </span>
          <span className="mx-2 text-slate-300">·</span>
          Barcode unit{' '}
          <span className="font-mono font-semibold text-slate-900">{stats.totalBarcodeUnit}</span>
        </div>
      </div>

      {/* Quick Action Bar (matches original SIMSAR dashboard workflow) */}
      <div className="flex flex-wrap items-center gap-2">
        {canManage && (
          <button
            type="button"
            onClick={onOpenAdd}
            className="h-9 px-4 rounded-lg bg-[#6d28d9] hover:bg-[#5b21b6] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Inventaris
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('inventaris')}
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Package className="w-3.5 h-3.5 text-slate-500" />
          Data Inventaris
        </button>
        <button
          type="button"
          onClick={() => onNavigate('verifikasi')}
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <CheckSquare className="w-3.5 h-3.5 text-slate-500" />
          Verifikasi
        </button>
        <button
          type="button"
          onClick={() => onNavigate('barcode')}
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Barcode className="w-3.5 h-3.5 text-slate-500" />
          Barcode &amp; Label
        </button>
        <button
          type="button"
          onClick={() => onNavigate('ruangan')}
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Building2 className="w-3.5 h-3.5 text-slate-500" />
          Ruangan
        </button>
        <button
          type="button"
          onClick={() => onNavigate('laporan')}
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <FileBarChart2 className="w-3.5 h-3.5 text-slate-500" />
          Laporan
        </button>
      </div>

      {/* 4 Primary KPI Cards (mirrors original SIMSAR: Total Unit, Ruangan, Barang Hilang, Belum Verifikasi) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('inventaris')}
          className="bg-white border border-slate-200 hover:border-[#6d28d9]/40 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Unit</span>
            <Package className="w-4 h-4 text-[#6d28d9]" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {stats.totalUnit.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.totalJenis} jenis inventaris
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ruangan')}
          className="bg-white border border-slate-200 hover:border-[#6d28d9]/40 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Ruangan</span>
            <Building2 className="w-4 h-4 text-slate-500" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {stats.totalRuanganAktif}
          </div>
          <div className="mt-1 text-xs text-slate-500">Ruangan aktif</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('laporan')}
          className="bg-white border border-slate-200 hover:border-red-300 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Barang Hilang</span>
            <AlertTriangle
              className={`w-4 h-4 ${stats.totalHilang > 0 ? 'text-red-600' : 'text-slate-400'}`}
            />
          </div>
          <div
            className={`mt-2 font-display text-3xl font-bold tabular-nums ${
              stats.totalHilang > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {stats.totalHilang}
          </div>
          <div className="mt-1 text-xs text-slate-500">Unit berstatus hilang</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('verifikasi')}
          className="bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Belum Verifikasi</span>
            <SearchCheck
              className={`w-4 h-4 ${stats.belumVerifikasi > 0 ? 'text-amber-600' : 'text-emerald-600'}`}
            />
          </div>
          <div
            className={`mt-2 font-display text-3xl font-bold tabular-nums ${
              stats.belumVerifikasi > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {stats.belumVerifikasi}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.belumVerifikasi > 0
              ? 'Data perlu diverifikasi'
              : 'Semua barang terverifikasi'}
          </div>
        </button>
      </div>

      {/* Empty State when fresh before entering real inventory */}
      {activeItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Database inventaris siap digunakan
          </h2>
          <p className="mt-2 max-w-lg mx-auto text-sm text-slate-600 leading-relaxed">
            Master data sudah tersedia ({snapshot.kategori.length} kategori,{' '}
            {snapshot.sumber_dana.length} sumber dana, {snapshot.kepemilikan.length} kepemilikan,
            dan {snapshot.ruangan.length} ruangan). Mulai catat barang riil (bisa lewat Scan Nota
            Otomatis) atau muat data contoh untuk uji coba.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3 flex-wrap">
            {canManage && (
              <button
                type="button"
                onClick={onOpenAdd}
                className="px-4 py-2 rounded-lg bg-[#6d28d9] hover:bg-[#5b21b6] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Barang Pertama
              </button>
            )}
            {currentUser.role === 'admin' && (
              <button
                type="button"
                disabled={loadingSample}
                onClick={onLoadSampleData}
                className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {loadingSample ? 'Memuat...' : 'Muat 6 Data Uji Coba'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Middle Row: Kondisi Inventaris + Nilai Perolehan */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Kondisi Inventaris</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  Cakupan cek fisik: <strong className="text-slate-900">{pctVerified}%</strong>
                </span>
              </div>

              <div className="grid grid-cols-3 divide-x divide-slate-200">
                <div className="pr-4">
                  <div className="text-xs text-slate-500">Baik</div>
                  <div className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                    {stats.totalBaik}
                  </div>
                  <div className="text-[11px] text-slate-500">unit</div>
                </div>
                <div className="px-4">
                  <div className="text-xs text-slate-500">Rusak Ringan</div>
                  <div className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
                    {stats.totalRusakRingan}
                  </div>
                  <div className="text-[11px] text-slate-500">unit</div>
                </div>
                <div className="pl-4">
                  <div className="text-xs text-slate-500">Rusak Berat</div>
                  <div className="mt-1 font-display text-2xl font-bold text-red-700 tabular-nums">
                    {stats.totalRusakBerat}
                  </div>
                  <div className="text-[11px] text-slate-500">unit</div>
                </div>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div
                  className="bg-emerald-600 h-full transition-all"
                  style={{
                    width: `${stats.totalUnit ? (stats.totalBaik / stats.totalUnit) * 100 : 0}%`,
                  }}
                />
                <div
                  className="bg-amber-500 h-full transition-all"
                  style={{
                    width: `${stats.totalUnit ? (stats.totalRusakRingan / stats.totalUnit) * 100 : 0}%`,
                  }}
                />
                <div
                  className="bg-red-600 h-full transition-all"
                  style={{
                    width: `${stats.totalUnit ? (stats.totalRusakBerat / stats.totalUnit) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#24104f] text-white rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-violet-200/90">Nilai Perolehan</div>
                <div className="mt-1.5 font-display text-3xl font-bold tracking-tight tabular-nums break-words">
                  {formatRupiah(stats.totalNilaiPerolehan)}
                </div>
                <div className="mt-1 text-xs text-violet-200/80">
                  Total nilai perolehan inventaris aktif
                </div>
              </div>

              {topSumberDana.length > 0 && (
                <div className="pt-3 border-t border-white/15 space-y-1.5 text-xs">
                  {topSumberDana.map((s) => (
                    <div key={s.name} className="flex items-center justify-between gap-2">
                      <span className="text-violet-100/85 truncate">{s.name}</span>
                      <span className="font-mono tabular-nums text-white shrink-0">
                        {formatRupiah(s.nilai)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Charts: Kategori & Ruangan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Inventaris Berdasarkan Kategori
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('kategori')}
                  className="text-xs text-[#6d28d9] hover:underline cursor-pointer"
                >
                  Kelola
                </button>
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={kategoriChartData}
                    layout="vertical"
                    margin={{ left: 10, right: 18 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={130}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      cursor={{ fill: '#F3F1FC' }}
                      contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                    />
                    <Bar
                      dataKey="unit"
                      name="Unit"
                      fill="#6d28d9"
                      radius={[0, 4, 4, 0]}
                      barSize={20}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Inventaris Berdasarkan Ruangan
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('ruangan')}
                  className="text-xs text-[#6d28d9] hover:underline cursor-pointer"
                >
                  Kelola
                </button>
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ruanganChartData}
                    layout="vertical"
                    margin={{ left: 10, right: 18 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={130}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      cursor={{ fill: '#F3F1FC' }}
                      contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                    />
                    <Bar
                      dataKey="unit"
                      name="Unit"
                      fill="#334155"
                      radius={[0, 4, 4, 0]}
                      barSize={20}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Bottom Row: Inventaris Terbaru + Kelengkapan Data */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Inventaris Terbaru</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('inventaris')}
                  className="text-xs font-medium text-[#6d28d9] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Lihat semua
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Kode</th>
                      <th className="py-2.5 px-4">Nama Barang</th>
                      <th className="py-2.5 px-4">Kategori</th>
                      <th className="py-2.5 px-4">Ruangan</th>
                      <th className="py-2.5 px-4 text-right">Jumlah</th>
                      <th className="py-2.5 px-4">Kondisi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentItems.map((item) => {
                      const room = snapshot.ruangan.find((r) => r.id === item.ruangan_id);
                      const kat = snapshot.kategori.find((k) => k.id === item.kategori_id);
                      const style = KONDISI_STYLES[item.kondisi];
                      return (
                        <tr
                          key={item.id}
                          onClick={() => onSelectItem(item.id)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {item.kode_inventaris}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900 max-w-[230px] truncate">
                            {item.nama_barang}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {kat?.nama_kategori || '-'}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {room?.nama_ruangan || '-'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                            {item.jumlah}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-xs font-medium whitespace-nowrap ${style.text}`}
                          >
                            {item.kondisi}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Perlu Ditindaklanjuti</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {stats.dataBelumLengkap} jenis data belum lengkap.
                  </p>
                </div>
              </div>
              <div className="divide-y divide-slate-100">
                {qualityAttention.length === 0 ? (
                  <div className="p-5 text-xs text-emerald-700">
                    Seluruh data inventaris sudah lengkap dan terverifikasi.
                  </div>
                ) : (
                  qualityAttention.map(({ item, issues }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectItem(item.id)}
                      className="w-full p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {item.nama_barang}
                      </div>
                      <div className="mt-0.5 text-xs text-amber-700 line-clamp-1">
                        {issues.map((x) => x.label).join(' · ')}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
