import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { downloadCsv } from '../lib/api';
import { formatDateId, formatRupiah, type BootstrapSnapshot } from '../types/simsar';

interface LaporanViewProps {
  snapshot: BootstrapSnapshot;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function LaporanView({ snapshot, onNotify }: LaporanViewProps) {
  const [ruanganId, setRuanganId] = useState('all');
  const [kategoriId, setKategoriId] = useState('all');
  const [kondisi, setKondisi] = useState('all');
  const [statusFisik, setStatusFisik] = useState('all');
  const [statusInv, setStatusInv] = useState('Aktif');
  const [sumberDanaId, setSumberDanaId] = useState('all');
  const [kepemilikanId, setKepemilikanId] = useState('all');
  const [tahun, setTahun] = useState('all');

  const years = useMemo(() => {
    const set = new Set<number>();
    snapshot.inventaris.forEach((i) => set.add(i.tahun_perolehan));
    return Array.from(set).sort((a, b) => b - a);
  }, [snapshot.inventaris]);

  const rows = useMemo(() => {
    return snapshot.inventaris.filter((i) => {
      if (ruanganId !== 'all' && String(i.ruangan_id) !== ruanganId) return false;
      if (kategoriId !== 'all' && String(i.kategori_id) !== kategoriId) return false;
      if (kondisi !== 'all' && i.kondisi !== kondisi) return false;
      if (statusFisik !== 'all' && i.status_fisik !== statusFisik) return false;
      if (statusInv !== 'all' && i.status_inventaris !== statusInv) return false;
      if (sumberDanaId !== 'all' && String(i.sumber_dana_id) !== sumberDanaId) return false;
      if (kepemilikanId !== 'all' && String(i.kepemilikan_id) !== kepemilikanId) return false;
      if (tahun !== 'all' && String(i.tahun_perolehan) !== tahun) return false;
      return true;
    });
  }, [
    snapshot.inventaris,
    ruanganId,
    kategoriId,
    kondisi,
    statusFisik,
    statusInv,
    sumberDanaId,
    kepemilikanId,
    tahun,
  ]);

  const rekap = useMemo(() => {
    return {
      totalUnit: rows.reduce((a, b) => a + b.jumlah, 0),
      baik: rows.reduce((a, b) => a + b.jumlah_baik, 0),
      rr: rows.reduce((a, b) => a + b.jumlah_rusak_ringan, 0),
      rb: rows.reduce((a, b) => a + b.jumlah_rusak_berat, 0),
      hilang: rows.filter((i) => i.status_fisik === 'Hilang').reduce((a, b) => a + b.jumlah, 0),
      nilai: rows.reduce((a, b) => a + b.nilai_perolehan, 0),
    };
  }, [rows]);

  function handleExport() {
    const headers = [
      'Kode',
      'Nama Barang',
      'Kategori',
      'Ruangan',
      'Jumlah',
      'Baik',
      'Rusak Ringan',
      'Rusak Berat',
      'Kondisi',
      'Status Fisik',
      'Sumber Dana',
      'Kepemilikan',
      'Tahun',
      'Nilai Perolehan',
    ];
    const data = rows.map((i) => [
      i.kode_inventaris,
      i.nama_barang,
      snapshot.kategori.find((k) => k.id === i.kategori_id)?.nama_kategori || '',
      snapshot.ruangan.find((r) => r.id === i.ruangan_id)?.nama_ruangan || '',
      i.jumlah,
      i.jumlah_baik,
      i.jumlah_rusak_ringan,
      i.jumlah_rusak_berat,
      i.kondisi,
      i.status_fisik,
      snapshot.sumber_dana.find((s) => s.id === i.sumber_dana_id)?.nama_sumber_dana || '',
      snapshot.kepemilikan.find((k) => k.id === i.kepemilikan_id)?.nama_kepemilikan || '',
      i.tahun_perolehan,
      i.nilai_perolehan,
    ]);
    downloadCsv(`laporan-inventaris-smkn1geger-${new Date().toISOString().slice(0, 10)}.csv`, headers, data);
    onNotify(`Laporan berisi ${rows.length} baris berhasil diekspor.`, 'success');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Laporan Inventaris
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Filter menyeluruh, ekspor spreadsheet CSV, dan cetak laporan resmi lengkap dengan kop sekolah.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel (CSV)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-4 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Laporan Resmi
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 no-print">
        <select value={ruanganId} onChange={(e) => setRuanganId(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Ruangan</option>
          {snapshot.ruangan.map((r) => (
            <option key={r.id} value={String(r.id)}>{r.nama_ruangan}</option>
          ))}
        </select>
        <select value={kategoriId} onChange={(e) => setKategoriId(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Kategori</option>
          {snapshot.kategori.map((k) => (
            <option key={k.id} value={String(k.id)}>{k.nama_kategori}</option>
          ))}
        </select>
        <select value={kondisi} onChange={(e) => setKondisi(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Kondisi</option>
          <option value="Baik">Baik</option>
          <option value="Rusak Ringan">Rusak Ringan</option>
          <option value="Rusak Berat">Rusak Berat</option>
        </select>
        <select value={statusFisik} onChange={(e) => setStatusFisik(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Status Fisik</option>
          <option value="Ada">Ada</option>
          <option value="Hilang">Hilang</option>
        </select>
        <select value={statusInv} onChange={(e) => setStatusInv(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Status Inventaris</option>
          <option value="Aktif">Aktif</option>
          <option value="Tidak Aktif">Tidak Aktif</option>
          <option value="Dihapuskan">Dihapuskan</option>
        </select>
        <select value={sumberDanaId} onChange={(e) => setSumberDanaId(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Sumber Dana</option>
          {snapshot.sumber_dana.map((s) => (
            <option key={s.id} value={String(s.id)}>{s.nama_sumber_dana}</option>
          ))}
        </select>
        <select value={kepemilikanId} onChange={(e) => setKepemilikanId(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Kepemilikan</option>
          {snapshot.kepemilikan.map((k) => (
            <option key={k.id} value={String(k.id)}>{k.nama_kepemilikan}</option>
          ))}
        </select>
        <select value={tahun} onChange={(e) => setTahun(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="all">Semua Tahun</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>{y}</option>
          ))}
        </select>
      </div>

      {/* Printable Report Surface */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8 print-surface space-y-6">
        {/* Official school header (shown clearly on print, subtle on screen) */}
        <div className="hidden print:flex items-center gap-4 border-b-2 border-slate-900 pb-4">
          <img
            src="/images/logo-sekolah.png"
            alt="Logo SMKN 1 Geger"
            referrerPolicy="no-referrer"
            className="w-16 h-16 object-contain"
          />
          <div className="text-center flex-1">
            <div className="text-xs font-semibold uppercase">
              Pemerintah Provinsi Jawa Timur · Dinas Pendidikan
            </div>
            <div className="font-display text-xl font-bold">SMK Negeri 1 Geger</div>
            <div className="text-xs">
              Laporan Rekapitulasi Inventaris Sarana dan Prasarana · Dicetak {formatDateId(new Date().toISOString())}
            </div>
          </div>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pb-5 border-b border-slate-200 tabular-nums">
          <div>
            <div className="text-[11px] text-slate-500">Total Unit</div>
            <div className="text-xl font-display font-bold text-slate-900">{rekap.totalUnit}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Baik</div>
            <div className="text-xl font-display font-bold text-emerald-700">{rekap.baik}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Rusak Ringan</div>
            <div className="text-xl font-display font-bold text-amber-700">{rekap.rr}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Rusak Berat</div>
            <div className="text-xl font-display font-bold text-red-700">{rekap.rb}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Hilang</div>
            <div className="text-xl font-display font-bold text-slate-900">{rekap.hilang}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Total Nilai</div>
            <div className="text-lg font-display font-bold text-slate-900">
              {formatRupiah(rekap.nilai)}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-300 text-left font-semibold text-slate-600">
                <th className="py-2 pr-3">Kode</th>
                <th className="py-2 px-2">Nama Barang</th>
                <th className="py-2 px-2">Kategori</th>
                <th className="py-2 px-2">Ruangan</th>
                <th className="py-2 px-2 text-right">Jml</th>
                <th className="py-2 px-2">Kondisi</th>
                <th className="py-2 px-2">Tahun</th>
                <th className="py-2 pl-2 text-right">Nilai Perolehan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Tidak ada data sesuai filter laporan.
                  </td>
                </tr>
              ) : (
                rows.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2 pr-3 font-mono text-slate-600 whitespace-nowrap">
                      {i.kode_inventaris}
                    </td>
                    <td className="py-2 px-2 font-medium text-slate-900">{i.nama_barang}</td>
                    <td className="py-2 px-2 text-slate-600">
                      {snapshot.kategori.find((k) => k.id === i.kategori_id)?.nama_kategori || '-'}
                    </td>
                    <td className="py-2 px-2 text-slate-600">
                      {snapshot.ruangan.find((r) => r.id === i.ruangan_id)?.nama_ruangan || '-'}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{i.jumlah}</td>
                    <td className="py-2 px-2">{i.kondisi}</td>
                    <td className="py-2 px-2 font-mono tabular-nums">{i.tahun_perolehan}</td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatRupiah(i.nilai_perolehan)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Signatures visible when printing */}
        <div className="hidden print:grid grid-cols-2 gap-10 pt-10 text-center text-xs">
          <div>
            <div>Mengetahui,</div>
            <div>Kepala SMK Negeri 1 Geger</div>
            <div className="h-16" />
            <div className="font-semibold underline">( __________________________ )</div>
            <div>NIP. ________________________</div>
          </div>
          <div>
            <div>Geger, {formatDateId(new Date().toISOString())}</div>
            <div>Pengurus Barang / Sarpras</div>
            <div className="h-16" />
            <div className="font-semibold underline">( __________________________ )</div>
            <div>NIP. ________________________</div>
          </div>
        </div>
      </div>
    </div>
  );
}
