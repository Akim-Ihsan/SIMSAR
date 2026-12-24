import { useMemo, useState } from 'react';
import { Download, FileText, Loader2, Printer } from 'lucide-react';
import { downloadCsv } from '../lib/api';
import { downloadLaporanPdf } from '../lib/pdf';
import { formatDateId, formatRupiah, type BootstrapSnapshot } from '../types/simsar';
import { KopSuratResmi } from './KopSuratResmi';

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
  const [pdfBusy, setPdfBusy] = useState(false);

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

  function buildFilterInfo(): string {
    const parts: string[] = [];
    if (ruanganId !== 'all') {
      const r = snapshot.ruangan.find((x) => String(x.id) === ruanganId);
      if (r) parts.push(`Ruangan: ${r.nama_ruangan}`);
    }
    if (kategoriId !== 'all') {
      const k = snapshot.kategori.find((x) => String(x.id) === kategoriId);
      if (k) parts.push(`Kategori: ${k.nama_kategori}`);
    }
    if (kondisi !== 'all') parts.push(`Kondisi: ${kondisi}`);
    if (statusFisik !== 'all') parts.push(`Status Fisik: ${statusFisik}`);
    if (statusInv !== 'all') parts.push(`Status: ${statusInv}`);
    if (tahun !== 'all') parts.push(`Tahun: ${tahun}`);
    return parts.join(', ');
  }

  async function handleDownloadPdf() {
    setPdfBusy(true);
    try {
      const filename = await downloadLaporanPdf(snapshot, rows, rekap, buildFilterInfo());
      onNotify(`PDF resmi siap cetak diunduh (${filename}).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat PDF laporan.', 'error');
    } finally {
      setPdfBusy(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <div className="space-y-6">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Rekapitulasi &amp; Ekspor</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Laporan Inventaris
          </h1>
          <p className="mt-1 text-sm text-violet-100/85">
            Filter menyeluruh, ekspor spreadsheet CSV, dan cetak laporan resmi lengkap dengan kop sekolah.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleExport}
            className="h-9 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void handleDownloadPdf()}
            className="h-9 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            Unduh PDF Resmi
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Laporan Resmi
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="simsar-card p-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 no-print">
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
      <div className="simsar-card p-6 lg:p-8 print-surface space-y-6">
        <KopSuratResmi profile={snapshot.school_profile} />
        <div className="text-center -mt-2">
          <h2 className="font-display text-base sm:text-lg font-bold tracking-wide uppercase text-slate-900">
            Laporan Rekapitulasi Inventaris Sarana dan Prasarana
          </h2>
          <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
            Dicetak tanggal {formatDateId(new Date().toISOString())}
          </div>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pb-5 border-b border-slate-200 tabular-nums">
          <div className="rounded-xl bg-[#f3f5fc] print:bg-transparent p-3 print:p-0">
            <div className="text-[11px] font-semibold text-slate-600">Total Unit</div>
            <div className="text-xl font-display font-extrabold text-[#1e1145]">{rekap.totalUnit}</div>
          </div>
          <div className="rounded-xl bg-emerald-50 print:bg-transparent p-3 print:p-0">
            <div className="text-[11px] font-semibold text-emerald-800">Baik</div>
            <div className="text-xl font-display font-extrabold text-emerald-700">{rekap.baik}</div>
          </div>
          <div className="rounded-xl bg-amber-50 print:bg-transparent p-3 print:p-0">
            <div className="text-[11px] font-semibold text-amber-800">Rusak Ringan</div>
            <div className="text-xl font-display font-extrabold text-amber-700">{rekap.rr}</div>
          </div>
          <div className="rounded-xl bg-rose-50 print:bg-transparent p-3 print:p-0">
            <div className="text-[11px] font-semibold text-rose-800">Rusak Berat</div>
            <div className="text-xl font-display font-extrabold text-rose-700">{rekap.rb}</div>
          </div>
          <div className="rounded-xl bg-slate-100 print:bg-transparent p-3 print:p-0">
            <div className="text-[11px] font-semibold text-slate-600">Hilang</div>
            <div className="text-xl font-display font-extrabold text-slate-900">{rekap.hilang}</div>
          </div>
          <div className="rounded-xl bg-[#ede9fe] print:bg-transparent p-3 print:p-0">
            <div className="text-[11px] font-semibold text-[#461b8d]">Total Nilai</div>
            <div className="text-base font-display font-extrabold text-[#2b1463]">
              {formatRupiah(rekap.nilai)}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto print-overflow-visible rounded-lg border border-slate-200/80 print:border-0">
          <table className="w-full text-xs print:border-collapse print:border print:border-slate-400">
            <thead>
              <tr className="simsar-thead text-left font-semibold">
                <th className="py-2.5 px-3 print:border print:border-slate-400">Kode</th>
                <th className="py-2.5 px-2 print:border print:border-slate-400">Nama Barang</th>
                <th className="py-2.5 px-2 print:border print:border-slate-400">Kategori</th>
                <th className="py-2.5 px-2 print:border print:border-slate-400">Ruangan</th>
                <th className="py-2.5 px-2 text-right print:border print:border-slate-400">Jml</th>
                <th className="py-2.5 px-2 print:border print:border-slate-400">Kondisi</th>
                <th className="py-2.5 px-2 print:border print:border-slate-400">Tahun</th>
                <th className="py-2.5 px-3 text-right print:border print:border-slate-400">Nilai Perolehan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500 print:border print:border-slate-400">
                    Tidak ada data sesuai filter laporan.
                  </td>
                </tr>
              ) : (
                rows.map((i) => (
                  <tr key={i.id} className="even:bg-[#f6f8fd] print:even:bg-transparent">
                    <td className="py-2 px-3 font-mono font-medium text-[#461b8d] print:text-slate-800 whitespace-nowrap print:border print:border-slate-400">
                      {i.kode_inventaris}
                    </td>
                    <td className="py-2 px-2 font-medium text-slate-900 print:border print:border-slate-400">{i.nama_barang}</td>
                    <td className="py-2 px-2 text-slate-600 print:text-slate-900 print:border print:border-slate-400">
                      {snapshot.kategori.find((k) => k.id === i.kategori_id)?.nama_kategori || '-'}
                    </td>
                    <td className="py-2 px-2 text-slate-600 print:text-slate-900 print:border print:border-slate-400">
                      {snapshot.ruangan.find((r) => r.id === i.ruangan_id)?.nama_ruangan || '-'}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums print:border print:border-slate-400">{i.jumlah}</td>
                    <td className="py-2 px-2 print:border print:border-slate-400">{i.kondisi}</td>
                    <td className="py-2 px-2 font-mono tabular-nums print:border print:border-slate-400">{i.tahun_perolehan}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap print:border print:border-slate-400">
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
            <div>Kepala {snapshot.school_profile.nama_sekolah}</div>
            <div className="h-16" />
            <div className="font-semibold underline">
              {snapshot.school_profile.kepala_sekolah_nama.trim() || '( __________________________ )'}
            </div>
            <div>
              {snapshot.school_profile.kepala_sekolah_nip.trim()
                ? `NIP. ${snapshot.school_profile.kepala_sekolah_nip.trim()}`
                : 'NIP. ________________________'}
            </div>
          </div>
          <div>
            <div>
              {snapshot.school_profile.kota_dokumen || 'Geger'}, {formatDateId(new Date().toISOString())}
            </div>
            <div>Pengurus Barang / Sarpras</div>
            <div className="h-16" />
            <div className="font-semibold underline">
              {snapshot.school_profile.pengurus_barang_nama.trim() || '( __________________________ )'}
            </div>
            <div>
              {snapshot.school_profile.pengurus_barang_nip.trim()
                ? `NIP. ${snapshot.school_profile.pengurus_barang_nip.trim()}`
                : 'NIP. ________________________'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
