import { useMemo, useState } from 'react';
import { Printer, Search } from 'lucide-react';
import { api } from '../lib/api';
import { type BootstrapSnapshot, type UserAccount } from '../types/simsar';
import { BarcodeSvg } from './BarcodeSvg';

interface BarcodeCenterViewProps {
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  preselectedItemIds?: number[];
  onClearPreselected?: () => void;
  onSelectItem: (itemId: number, unitId?: number) => void;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function BarcodeCenterView({
  snapshot,
  currentUser,
  preselectedItemIds,
  onClearPreselected,
  onSelectItem,
  onSnapshotUpdate,
  onNotify,
}: BarcodeCenterViewProps) {
  const canManage = currentUser.role === 'admin' || currentUser.role === 'operator';
  const [search, setSearch] = useState('');
  const [roomId, setRoomId] = useState('all');
  const [itemFilter, setItemFilter] = useState<string>(
    preselectedItemIds && preselectedItemIds.length === 1 ? String(preselectedItemIds[0]) : 'all'
  );
  const [labelCols, setLabelCols] = useState<3 | 4>(3);
  const [busyId, setBusyId] = useState<number | null>(null);

  const missingBarcodeItems = useMemo(
    () =>
      snapshot.inventaris.filter((item) => {
        if (item.mode_pelacakan !== 'unit') return false;
        const count = snapshot.inventaris_unit.filter((u) => u.inventaris_id === item.id).length;
        return count < item.jumlah;
      }),
    [snapshot.inventaris, snapshot.inventaris_unit]
  );

  const visibleUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.inventaris_unit.filter((u) => {
      if (preselectedItemIds && preselectedItemIds.length > 0 && !preselectedItemIds.includes(u.inventaris_id)) {
        return false;
      }
      if (roomId !== 'all' && String(u.ruangan_id) !== roomId) return false;
      if (itemFilter !== 'all' && String(u.inventaris_id) !== itemFilter) return false;
      if (q) {
        const parent = snapshot.inventaris.find((i) => i.id === u.inventaris_id);
        const hay = `${u.kode_barcode} ${u.nomor_seri} ${parent?.nama_barang || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot.inventaris_unit, snapshot.inventaris, preselectedItemIds, roomId, itemFilter, search]);

  async function handleGenerateMissing(itemId: number) {
    setBusyId(itemId);
    try {
      const res = await api.generateBarcodes(itemId);
      onSnapshotUpdate(res.snapshot);
      onNotify(`${res.createdCount} kode barcode unit berhasil dibuat.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat barcode.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Barcode & Label Unit (Code 128)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Format terstandar <span className="font-mono text-slate-800">[Sumber Dana]-[Tahun]-INV-[Nomor Unik]</span>.
            Nomor tidak pernah dipakai ulang meski barang dihapus.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={visibleUnits.length === 0}
          className="h-9 px-4 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          Cetak {visibleUnits.length} Label
        </button>
      </div>

      {/* Sequence tracker */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 no-print">
        <div className="text-xs font-semibold text-slate-500 mb-2">
          Penomoran Monotonik Aktif
        </div>
        {snapshot.barcode_sequences.length === 0 ? (
          <div className="text-xs text-slate-500">
            Belum ada nomor barcode yang diterbitkan. Nomor akan otomatis berjalan mulai dari 00001.
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
            {snapshot.barcode_sequences.map((s) => (
              <div key={s.key} className="font-mono tabular-nums">
                <span className="text-slate-500">{s.key}:</span>{' '}
                <strong className="text-slate-900">
                  {s.key}-INV-{String(s.last_number).padStart(5, '0')}
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>

      {missingBarcodeItems.length > 0 && canManage && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2 no-print">
          <div className="text-xs font-semibold text-amber-900">
            {missingBarcodeItems.length} barang mode per-unit belum memiliki barcode lengkap
          </div>
          <div className="divide-y divide-amber-200/70">
            {missingBarcodeItems.map((item) => {
              const curr = snapshot.inventaris_unit.filter((u) => u.inventaris_id === item.id).length;
              return (
                <div key={item.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <span className="text-amber-900">
                    <strong>{item.nama_barang}</strong> ({curr}/{item.jumlah} unit)
                  </span>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleGenerateMissing(item.id)}
                    className="px-3 py-1 rounded bg-amber-800 hover:bg-amber-900 text-white font-medium cursor-pointer"
                  >
                    {busyId === item.id ? 'Membuat...' : `Terbitkan ${item.jumlah - curr} Barcode`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-2.5 items-stretch md:items-center no-print">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode barcode, nomor seri, atau nama barang..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#4F39B8]"
          />
        </div>
        <select
          value={roomId}
          onChange={(e) => setRoomId(e.target.value)}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
        >
          <option value="all">Semua Ruangan</option>
          {snapshot.ruangan.map((r) => (
            <option key={r.id} value={String(r.id)}>
              {r.nama_ruangan}
            </option>
          ))}
        </select>
        <select
          value={itemFilter}
          onChange={(e) => setItemFilter(e.target.value)}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs max-w-[240px]"
        >
          <option value="all">Semua Barang</option>
          {snapshot.inventaris
            .filter((i) => i.mode_pelacakan === 'unit')
            .map((i) => (
              <option key={i.id} value={String(i.id)}>
                {i.nama_barang}
              </option>
            ))}
        </select>
        <select
          value={labelCols}
          onChange={(e) => setLabelCols(Number(e.target.value) as 3 | 4)}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
        >
          <option value={3}>3 Kolom Label / Baris</option>
          <option value={4}>4 Kolom Label / Baris</option>
        </select>
        {preselectedItemIds && preselectedItemIds.length > 0 && (
          <button
            type="button"
            onClick={onClearPreselected}
            className="h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Tampilkan Semua
          </button>
        )}
      </div>

      {/* Printable Label Sheet */}
      {visibleUnits.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500 no-print">
          Belum ada label barcode unit yang sesuai filter. Tambahkan barang mode "Per Unit" untuk menerbitkan barcode Code 128 otomatis.
        </div>
      ) : (
        <div
          className={`grid gap-3 print-surface ${
            labelCols === 4
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3'
          }`}
        >
          {visibleUnits.map((u) => {
            const parent = snapshot.inventaris.find((i) => i.id === u.inventaris_id);
            const room = snapshot.ruangan.find((r) => r.id === u.ruangan_id);
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectItem(u.inventaris_id, u.id)}
                className="bg-white border border-slate-300 rounded-lg p-3 text-center hover:border-[#4F39B8] transition-colors flex flex-col items-center justify-between gap-1.5 print-break-inside-avoid cursor-pointer"
              >
                <div className="w-full flex items-center justify-between text-[10px] font-semibold text-slate-600 border-b border-slate-200 pb-1">
                  <span>SMKN 1 GEGER</span>
                  <span className="font-mono">{room?.kode_ruangan || '-'}</span>
                </div>
                <div className="text-xs font-semibold text-slate-900 line-clamp-1 w-full">
                  {parent?.nama_barang || 'Barang Inventaris'}
                </div>
                <div className="py-0.5">
                  <BarcodeSvg value={u.kode_barcode} height={38} width={1.35} fontSize={10} />
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  Unit #{u.nomor_urut} · {parent?.tahun_perolehan || ''}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
