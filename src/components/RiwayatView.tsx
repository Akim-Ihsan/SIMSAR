import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatDateId, type BootstrapSnapshot } from '../types/simsar';

interface RiwayatViewProps {
  snapshot: BootstrapSnapshot;
  onSelectItem: (itemId: number) => void;
}

export function RiwayatView({ snapshot, onSelectItem }: RiwayatViewProps) {
  const [search, setSearch] = useState('');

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
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Riwayat Inventaris
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Rekam jejak pencatatan awal, perpindahan lokasi, serah terima (BAST), dan perubahan penanggung jawab.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari barang, jenis transaksi, lokasi, atau nomor BAST..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#4F39B8]"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada riwayat perpindahan atau transaksi inventaris.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Barang</th>
                  <th className="py-2.5 px-4">Transaksi</th>
                  <th className="py-2.5 px-4">Lokasi Lama → Baru</th>
                  <th className="py-2.5 px-4">PJ Lama → Baru</th>
                  <th className="py-2.5 px-4 text-right">Jml</th>
                  <th className="py-2.5 px-4">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const item = snapshot.inventaris.find((i) => i.id === r.inventaris_id);
                  const rOld = snapshot.ruangan.find((x) => x.id === r.ruangan_lama_id)?.nama_ruangan || '-';
                  const rNew = snapshot.ruangan.find((x) => x.id === r.ruangan_baru_id)?.nama_ruangan || '-';
                  return (
                    <tr
                      key={r.id}
                      onClick={() => item && onSelectItem(item.id)}
                      className="hover:bg-slate-50 cursor-pointer"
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
