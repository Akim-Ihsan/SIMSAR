import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  CheckCircle2,
  CheckSquare,
  FileBarChart2,
  Package,
  Plus,
  SearchCheck,
  Wallet,
} from 'lucide-react';
import {
  KONDISI_STYLES,
  formatRupiah,
  getInventarisQualityIssues,
  type BootstrapSnapshot,
  type UserAccount,
} from '../types/simsar';
import type { NavPage } from './CommandPalette';

const KATEGORI_BAR_COLORS = [
  '#5b21b6',
  '#6d28d9',
  '#7c3aed',
  '#4f46e5',
  '#6366f1',
  '#8b5cf6',
];

const RUANGAN_BAR_COLORS = [
  '#0f766e',
  '#0d9488',
  '#0369a1',
  '#0284c7',
  '#0891b2',
  '#0e7490',
];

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
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl simsar-hero text-white p-6 lg:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full border border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-24 -bottom-28 w-56 h-56 rounded-full border border-white/[0.08]"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-violet-200/90">
              SMK Negeri 1 Geger · Sistem Inventaris Sarana &amp; Prasarana
            </div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-balance">
              Dashboard Inventaris
            </h1>
            <p className="text-sm text-violet-100/85 max-w-2xl">
              Pantau jumlah unit, sebaran ruangan, kelengkapan verifikasi fisik, serta nilai
              perolehan aset sekolah dalam satu tampilan.
            </p>
          </div>

          <div className="flex items-center gap-6 shrink-0 pt-2 lg:pt-0 border-t border-white/15 lg:border-t-0">
            <div>
              <div className="text-[11px] font-medium text-violet-200/85">Terverifikasi</div>
              <div className="mt-0.5 font-display text-xl font-bold font-mono tabular-nums text-white">
                {stats.sudahVerifikasi}/{stats.totalJenis}
              </div>
            </div>
            <div className="h-9 w-px bg-white/20" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-medium text-violet-200/85">Barcode Unit</div>
              <div className="mt-0.5 font-display text-xl font-bold font-mono tabular-nums text-emerald-300">
                {stats.totalBarcodeUnit}
              </div>
            </div>
            <div className="h-9 w-px bg-white/20" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-medium text-violet-200/85">Cakupan Cek</div>
              <div className="mt-0.5 font-display text-xl font-bold font-mono tabular-nums text-sky-200">
                {pctVerified}%
              </div>
            </div>
          </div>
        </div>

        {/* Quick Action Strip */}
        <div className="relative z-10 mt-6 pt-5 border-t border-white/15 flex flex-wrap items-center gap-2">
          {canManage && (
            <button
              type="button"
              onClick={onOpenAdd}
              className="h-9 px-4 rounded-xl bg-white text-[#2b1463] hover:bg-violet-50 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Inventaris
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('inventaris')}
            className="h-9 px-3.5 rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/18 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 text-violet-200" />
            Data Inventaris
          </button>
          <button
            type="button"
            onClick={() => onNavigate('verifikasi')}
            className="h-9 px-3.5 rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/18 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <CheckSquare className="w-3.5 h-3.5 text-amber-300" />
            Verifikasi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('barcode')}
            className="h-9 px-3.5 rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/18 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Barcode className="w-3.5 h-3.5 text-emerald-300" />
            Barcode &amp; Label
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ruangan')}
            className="h-9 px-3.5 rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/18 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-sky-300" />
            Ruangan
          </button>
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="h-9 px-3.5 rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/18 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <FileBarChart2 className="w-3.5 h-3.5 text-violet-200" />
            Laporan
          </button>
        </div>
      </section>

      {/* 4 Color-Accented KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('inventaris')}
          className="simsar-card p-5 text-left hover:border-[#6d28d9]/50 hover:-translate-y-0.5 transition-all cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-slate-600">Total Unit</span>
              <div className="mt-2 font-display text-3xl font-extrabold text-[#1e1145] tabular-nums">
                {stats.totalUnit.toLocaleString('id-ID')}
              </div>
              <div className="mt-1.5 text-xs text-slate-600 tabular-nums">
                {stats.totalJenis} jenis inventaris
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#ede9fe] text-[#5b21b6] flex items-center justify-center shrink-0 group-hover:bg-[#5b21b6] group-hover:text-white transition-colors">
              <Package className="w-5 h-5" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ruangan')}
          className="simsar-card p-5 text-left hover:border-sky-500/50 hover:-translate-y-0.5 transition-all cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-slate-600">Ruangan</span>
              <div className="mt-2 font-display text-3xl font-extrabold text-sky-900 tabular-nums">
                {stats.totalRuanganAktif}
              </div>
              <div className="mt-1.5 text-xs text-slate-600">Ruangan aktif</div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0 group-hover:bg-sky-700 group-hover:text-white transition-colors">
              <Building2 className="w-5 h-5" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('laporan')}
          className="simsar-card p-5 text-left hover:border-rose-400 hover:-translate-y-0.5 transition-all cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-slate-600">Barang Hilang</span>
              <div
                className={`mt-2 font-display text-3xl font-extrabold tabular-nums ${
                  stats.totalHilang > 0 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {stats.totalHilang}
              </div>
              <div className="mt-1.5 text-xs text-slate-600">Unit berstatus hilang</div>
            </div>
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                stats.totalHilang > 0
                  ? 'bg-rose-100 text-rose-700 group-hover:bg-rose-700 group-hover:text-white'
                  : 'bg-slate-100 text-slate-600 group-hover:bg-slate-700 group-hover:text-white'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('verifikasi')}
          className="simsar-card p-5 text-left hover:border-amber-400 hover:-translate-y-0.5 transition-all cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-slate-600">Belum Verifikasi</span>
              <div
                className={`mt-2 font-display text-3xl font-extrabold tabular-nums ${
                  stats.belumVerifikasi > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {stats.belumVerifikasi}
              </div>
              <div className="mt-1.5 text-xs text-slate-600">
                {stats.belumVerifikasi > 0
                  ? 'Data perlu diverifikasi'
                  : 'Semua barang terverifikasi'}
              </div>
            </div>
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                stats.belumVerifikasi > 0
                  ? 'bg-amber-100 text-amber-700 group-hover:bg-amber-600 group-hover:text-white'
                  : 'bg-emerald-100 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white'
              }`}
            >
              {stats.belumVerifikasi > 0 ? (
                <SearchCheck className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
          </div>
        </button>
      </div>

      {/* Empty State when fresh before entering real inventory */}
      {activeItems.length === 0 ? (
        <div className="simsar-card p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#ede9fe] text-[#5b21b6] flex items-center justify-center mx-auto mb-4">
            <Package className="w-6 h-6" />
          </div>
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
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#5b21b6] to-[#7c3aed] hover:from-[#4c1d95] hover:to-[#6d28d9] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-md cursor-pointer"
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
                className="px-4 py-2.5 rounded-xl border border-slate-300 bg-[#f4f6fc] hover:bg-slate-200/70 text-slate-800 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {loadingSample ? 'Memuat...' : 'Muat 6 Data Uji Coba'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Middle Row: Kondisi Inventaris + Nilai Perolehan */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 simsar-card overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#1e1145]">Kondisi Inventaris</h2>
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  Cakupan cek fisik:{' '}
                  <strong className="text-[#5b21b6] font-mono">{pctVerified}%</strong>
                </span>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-5">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-emerald-50 p-4">
                    <div className="text-xs font-semibold text-emerald-800">Baik</div>
                    <div className="mt-1 font-display text-3xl font-extrabold text-emerald-700 tabular-nums">
                      {stats.totalBaik}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-emerald-800/80 tabular-nums">
                      {stats.totalUnit
                        ? `${Math.round((stats.totalBaik / stats.totalUnit) * 100)}% dari total`
                        : '0%'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-4">
                    <div className="text-xs font-semibold text-amber-800">Rusak Ringan</div>
                    <div className="mt-1 font-display text-3xl font-extrabold text-amber-700 tabular-nums">
                      {stats.totalRusakRingan}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-amber-800/80 tabular-nums">
                      {stats.totalUnit
                        ? `${Math.round((stats.totalRusakRingan / stats.totalUnit) * 100)}% dari total`
                        : '0%'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-rose-50 p-4">
                    <div className="text-xs font-semibold text-rose-800">Rusak Berat</div>
                    <div className="mt-1 font-display text-3xl font-extrabold text-rose-700 tabular-nums">
                      {stats.totalRusakBerat}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-rose-800/80 tabular-nums">
                      {stats.totalUnit
                        ? `${Math.round((stats.totalRusakBerat / stats.totalUnit) * 100)}% dari total`
                        : '0%'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="h-3 w-full rounded-full bg-slate-200/80 overflow-hidden flex">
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
                      className="bg-rose-600 h-full transition-all"
                      style={{
                        width: `${stats.totalUnit ? (stats.totalRusakBerat / stats.totalUnit) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                    <span>Total barang aktif tercatat</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {stats.totalUnit.toLocaleString('id-ID')} unit
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 simsar-hero text-white rounded-2xl p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-violet-200">Nilai Perolehan</div>
                  <div className="w-9 h-9 rounded-xl bg-white/12 flex items-center justify-center">
                    <Wallet className="w-4 h-4 text-emerald-300" />
                  </div>
                </div>
                <div className="mt-2 font-display text-3xl font-extrabold tracking-tight tabular-nums break-words">
                  {formatRupiah(stats.totalNilaiPerolehan)}
                </div>
                <div className="mt-1 text-xs text-violet-200/85">
                  Akumulasi nilai perolehan inventaris aktif
                </div>
              </div>

              {topSumberDana.length > 0 && (
                <div className="pt-4 border-t border-white/15 space-y-3 text-xs">
                  {topSumberDana.map((s) => {
                    const share = stats.totalNilaiPerolehan
                      ? Math.round((s.nilai / stats.totalNilaiPerolehan) * 100)
                      : 0;
                    return (
                      <div key={s.name} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-violet-100 font-medium truncate">{s.name}</span>
                          <span className="font-mono tabular-nums text-white shrink-0">
                            {formatRupiah(s.nilai)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-emerald-400 to-sky-300 rounded-full"
                            style={{ width: `${Math.max(share, 4)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Charts: Kategori & Ruangan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="simsar-card overflow-hidden">
              <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1e1145]">
                  Inventaris Berdasarkan Kategori
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('kategori')}
                  className="text-xs font-semibold text-[#5b21b6] hover:underline cursor-pointer"
                >
                  Kelola
                </button>
              </div>
              <div className="p-5 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={kategoriChartData}
                    layout="vertical"
                    margin={{ left: 10, right: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={132}
                      tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 500 }}
                    />
                    <Tooltip
                      cursor={{ fill: '#ede9fe' }}
                      contentStyle={{
                        borderRadius: 10,
                        border: '1px solid #c4b5fd',
                        fontSize: 12,
                        boxShadow: '0 8px 20px rgba(36,16,79,0.12)',
                      }}
                    />
                    <Bar dataKey="unit" name="Unit" radius={[0, 6, 6, 0]} barSize={20}>
                      {kategoriChartData.map((_, idx) => (
                        <Cell
                          key={idx}
                          fill={KATEGORI_BAR_COLORS[idx % KATEGORI_BAR_COLORS.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="simsar-card overflow-hidden">
              <div className="px-5 py-3.5 bg-[#f0f7fb] border-b border-sky-950/10 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0c4a6e]">
                  Inventaris Berdasarkan Ruangan
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('ruangan')}
                  className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  Kelola
                </button>
              </div>
              <div className="p-5 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ruanganChartData}
                    layout="vertical"
                    margin={{ left: 10, right: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={132}
                      tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 500 }}
                    />
                    <Tooltip
                      cursor={{ fill: '#e0f2fe' }}
                      contentStyle={{
                        borderRadius: 10,
                        border: '1px solid #7dd3fc',
                        fontSize: 12,
                        boxShadow: '0 8px 20px rgba(3,105,161,0.12)',
                      }}
                    />
                    <Bar dataKey="unit" name="Unit" radius={[0, 6, 6, 0]} barSize={20}>
                      {ruanganChartData.map((_, idx) => (
                        <Cell
                          key={idx}
                          fill={RUANGAN_BAR_COLORS[idx % RUANGAN_BAR_COLORS.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Bottom Row: Inventaris Terbaru + Kelengkapan Data */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8 simsar-card overflow-hidden">
              <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1e1145]">Inventaris Terbaru</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('inventaris')}
                  className="text-xs font-semibold text-[#5b21b6] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Lihat semua
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="simsar-thead text-left text-xs font-semibold">
                      <th className="py-2.5 px-4">Kode</th>
                      <th className="py-2.5 px-4">Nama Barang</th>
                      <th className="py-2.5 px-4">Kategori</th>
                      <th className="py-2.5 px-4">Ruangan</th>
                      <th className="py-2.5 px-4 text-right">Jumlah</th>
                      <th className="py-2.5 px-4">Kondisi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {recentItems.map((item) => {
                      const room = snapshot.ruangan.find((r) => r.id === item.ruangan_id);
                      const kat = snapshot.kategori.find((k) => k.id === item.kategori_id);
                      const style = KONDISI_STYLES[item.kondisi];
                      return (
                        <tr
                          key={item.id}
                          onClick={() => onSelectItem(item.id)}
                          className="even:bg-[#f6f8fd] hover:bg-[#ede9fe]/60 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4 font-mono text-xs font-medium text-[#461b8d] whitespace-nowrap">
                            {item.kode_inventaris}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 max-w-[230px] truncate">
                            {item.nama_barang}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                            {kat?.nama_kategori || '-'}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                            {room?.nama_ruangan || '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {item.jumlah}
                          </td>
                          <td
                            className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${style.text}`}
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

            <div className="xl:col-span-4 simsar-card overflow-hidden">
              <div
                className={`px-5 py-3.5 border-b ${
                  qualityAttention.length > 0
                    ? 'bg-amber-100/80 border-amber-200 text-amber-950'
                    : 'bg-emerald-100/80 border-emerald-200 text-emerald-950'
                }`}
              >
                <h2 className="text-sm font-bold">Perlu Ditindaklanjuti</h2>
                <p className="text-xs opacity-85 mt-0.5 tabular-nums">
                  {qualityAttention.length > 0
                    ? `${stats.dataBelumLengkap} jenis data belum lengkap.`
                    : 'Semua data sudah rapi.'}
                </p>
              </div>
              <div className="divide-y divide-slate-200/70">
                {qualityAttention.length === 0 ? (
                  <div className="p-5 text-xs font-medium text-emerald-800 bg-emerald-50/40">
                    Seluruh data inventaris sudah lengkap dan terverifikasi.
                  </div>
                ) : (
                  qualityAttention.map(({ item, issues }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectItem(item.id)}
                      className="w-full p-4 text-left hover:bg-amber-50/70 transition-colors cursor-pointer"
                    >
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {item.nama_barang}
                      </div>
                      <div className="mt-1 text-xs font-medium text-amber-800 line-clamp-1">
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
