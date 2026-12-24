import { useMemo, useState } from 'react';
import { FileText, Loader2, Printer, Search } from 'lucide-react';
import { downloadRiwayatPdf } from '../lib/pdf';
import { formatDateId, type BootstrapSnapshot } from '../types/simsar';
import { KopSuratResmi } from './KopSuratResmi';

interface RiwayatViewProps {
  snapshot: BootstrapSnapshot;
  onSelectItem: (itemId: number) => void;
  onNotify?: (msg: string, tone?: 'success' | 'error') => void;
}

export function RiwayatView({ snapshot, onSelectItem, onNotify }: RiwayatViewProps) {
  const [search, setSearch] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.inventaris_riwayat.filter((r) => {
      if (!q) return true;
      const item = snapshot.inventaris.find((i) => i.id === r.inventaris_id);
      const rOld = snapshot.ruangan.find((x) => x.id === r.ruangan_lama_id)?.nama_ruangan || '';
      const rNew = snapshot.ruangan.find((x) => x.id === r.ruangan_baru_id)?.nama_ruangan || '';
      return [
        r.jenis_transaksi,
        r.pj_lama,
        r.pj_baru,
        r.keterangan,
        item?.nama_barang || '',
        item?.kode_inventaris || '',
        rOld,
        rNew,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [snapshot, search]);

  return (
    <div className="space-y-5">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Jejak Audit &amp; Transaksi</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Riwayat Inventaris
          </h1>
          <p className="mt-1 text-sm text-violet-100/85">
            Rekam jejak pencatatan awal, perpindahan lokasi, serah terima (BAST), dan perubahan penanggung jawab.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={rows.length === 0 || pdfBusy}
            onClick={async () => {
              setPdfBusy(true);
              try {
                const filename = await downloadRiwayatPdf(snapshot, rows);
                onNotify?.(`PDF riwayat inventaris diunduh (${filename}).`, 'success');
              } catch (err) {
                onNotify?.(err instanceof Error ? err.message : 'Gagal membuat PDF riwayat.', 'error');
              } finally {
                setPdfBusy(false);
              }
            }}
            className="h-9 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer"
          >
            {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            Unduh PDF Resmi
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={rows.length === 0}
            className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 disabled:opacity-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Resmi
          </button>
        </div>
      </div>

      <div className="simsar-card p-4 no-print">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#5b21b6] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari barang, jenis transaksi, lokasi, atau nomor BAST..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 bg-[#f6f8fd] focus:bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#5b21b6]/25 focus:border-[#5b21b6]"
          />
        </div>
      </div>

      <div className="hidden print:block mb-4">
        <KopSuratResmi profile={snapshot.school_profile} />
        <div className="text-center mt-3">
          <h2 className="font-display text-base font-bold uppercase tracking-wide text-black">
            Riwayat Audit &amp; Mutasi Inventaris
          </h2>
          <div className="text-xs text-slate-700 mt-0.5 tabular-nums">
            Dicetak tanggal {formatDateId(new Date().toISOString())}
          </div>
        </div>
      </div>

      <div className="simsar-card overflow-hidden print-surface">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">
            Belum ada riwayat perpindahan atau transaksi inventaris.
          </div>
        ) : (
          <div className="overflow-x-auto print-overflow-visible">
            <table className="w-full text-sm">
              <thead>
                <tr className="simsar-thead text-left text-xs font-semibold">
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Barang</th>
                  <th className="py-3 px-4">Transaksi</th>
                  <th className="py-3 px-4">Lokasi Lama → Baru</th>
                  <th className="py-3 px-4">PJ Lama → Baru</th>
                  <th className="py-3 px-4 text-right">Jml</th>
                  <th className="py-3 px-4">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {rows.map((r) => {
                  const item = snapshot.inventaris.find((i) => i.id === r.inventaris_id);
                  const rOld = snapshot.ruangan.find((x) => x.id === r.ruangan_lama_id)?.nama_ruangan || '-';
                  const rNew = snapshot.ruangan.find((x) => x.id === r.ruangan_baru_id)?.nama_ruangan || '-';
                  return (
                    <tr
                      key={r.id}
                      onClick={() => item && onSelectItem(item.id)}
                      className="even:bg-[#f6f8fd] hover:bg-[#ede9fe]/60 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateId(r.tanggal)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{item?.nama_barang || '-'}</div>
                        <div className="text-xs font-mono text-slate-500">{item?.kode_inventaris || ''}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {r.jenis_transaksi}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {rOld} → {rNew}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {r.pj_lama} → {r.pj_baru}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                        {r.jumlah}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500 max-w-[200px] truncate">
                        {r.keterangan || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
