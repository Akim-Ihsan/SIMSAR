import { useMemo, useState, type FormEvent } from 'react';
import { Barcode, Check, CheckCheck } from 'lucide-react';
import { api } from '../lib/api';
import {
  KONDISI_STYLES,
  formatDateId,
  type BootstrapSnapshot,
  type UserAccount,
} from '../types/simsar';

interface VerifikasiViewProps {
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  onSelectItem: (itemId: number, unitId?: number) => void;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function VerifikasiView({
  snapshot,
  currentUser,
  onSelectItem,
  onSnapshotUpdate,
  onNotify,
}: VerifikasiViewProps) {
  const canManage = currentUser.role === 'admin' || currentUser.role === 'operator';
  const [scanInput, setScanInput] = useState('');
  const [roomFilter, setRoomFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'unverified' | 'verified' | 'all'>('unverified');
  const [busy, setBusy] = useState(false);

  const activeItems = useMemo(
    () => snapshot.inventaris.filter((i) => i.status_inventaris === 'Aktif'),
    [snapshot.inventaris]
  );

  const filtered = useMemo(() => {
    return activeItems.filter((i) => {
      if (roomFilter !== 'all' && String(i.ruangan_id) !== roomFilter) return false;
      if (statusFilter === 'unverified' && i.tanggal_verifikasi) return false;
      if (statusFilter === 'verified' && !i.tanggal_verifikasi) return false;
      return true;
    });
  }, [activeItems, roomFilter, statusFilter]);

  const roomProgress = useMemo(() => {
    return snapshot.ruangan
      .map((r) => {
        const items = activeItems.filter((i) => i.ruangan_id === r.id);
        const verified = items.filter((i) => Boolean(i.tanggal_verifikasi)).length;
        return { room: r, total: items.length, verified };
      })
      .filter((x) => x.total > 0);
  }, [snapshot.ruangan, activeItems]);

  async function handleScanSubmit(e: FormEvent) {
    e.preventDefault();
    const code = scanInput.trim().toLowerCase();
    if (!code) return;
    const matchedUnit = snapshot.inventaris_unit.find(
      (u) => u.kode_barcode.toLowerCase() === code || u.nomor_seri.toLowerCase() === code
    );
    if (matchedUnit) {
      if (canManage) {
        setBusy(true);
        try {
          const res = await api.updateUnit(matchedUnit.id, { verifyNow: true });
          onSnapshotUpdate(res.snapshot);
          onNotify(`Barcode ${matchedUnit.kode_barcode} terverifikasi fisik.`, 'success');
          setScanInput('');
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Gagal memverifikasi barcode.', 'error');
        } finally {
          setBusy(false);
        }
      }
      onSelectItem(matchedUnit.inventaris_id, matchedUnit.id);
      return;
    }

    const matchedItem = snapshot.inventaris.find(
      (i) => i.kode_inventaris.toLowerCase() === code || i.nomor_seri.toLowerCase() === code
    );
    if (matchedItem) {
      onSelectItem(matchedItem.id);
      setScanInput('');
      return;
    }

    onNotify(`Kode "${scanInput.trim()}" tidak ditemukan.`, 'error');
  }

  async function handleVerifySingle(id: number, nama: string) {
    setBusy(true);
    try {
      const res = await api.verify({ ids: [id], catatan: 'Pemeriksaan fisik ruangan' });
      onSnapshotUpdate(res.snapshot);
      onNotify(`${nama} ditandai terverifikasi.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memverifikasi.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyAllVisible() {
    const ids = filtered.filter((i) => !i.tanggal_verifikasi).map((i) => i.id);
    if (ids.length === 0) return;
    if (!window.confirm(`Verifikasi sekaligus ${ids.length} barang yang tampil?`)) return;
    setBusy(true);
    try {
      const res = await api.verify({
        ids,
        catatan: 'Verifikasi massal pemeriksaan fisik',
      });
      onSnapshotUpdate(res.snapshot);
      onNotify(`${res.verifiedCount} barang selesai diverifikasi.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal verifikasi massal.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white">
        <div className="text-xs font-medium text-violet-200/90">Pemeriksaan Fisik Aset</div>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
          Verifikasi Fisik
        </h1>
        <p className="mt-1 text-sm text-violet-100/85">
          Scan barcode Code 128 dengan scanner USB atau verifikasi massal per ruangan.
        </p>

        {/* USB Scanner Bar */}
        <form
          onSubmit={handleScanSubmit}
          className="mt-5 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center"
        >
          <div className="relative flex-1">
            <Barcode className="w-4 h-4 text-[#5b21b6] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan atau ketik kode barcode (contoh: BOS-2026-INV-00001) lalu Enter..."
              className="w-full h-10 pl-10 pr-3 rounded-xl border border-white/20 bg-white text-slate-900 placeholder:text-slate-500 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !scanInput.trim()}
            className="h-10 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#1e1145] text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
          >
            {canManage ? 'Scan & Verifikasi' : 'Cari Kode'}
          </button>
        </form>
      </div>

      {/* Progress per ruangan */}
      {roomProgress.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {roomProgress.map(({ room, total, verified }) => {
            const pct = total ? Math.round((verified / total) * 100) : 0;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => setRoomFilter(String(room.id))}
                className={`simsar-card p-4 text-left transition-all cursor-pointer ${
                  roomFilter === String(room.id)
                    ? 'border-[#5b21b6] ring-2 ring-[#5b21b6]/20 bg-[#f5f3ff]'
                    : 'hover:border-[#5b21b6]/40'
                }`}
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="font-bold text-slate-900 truncate">{room.nama_ruangan}</span>
                  <span className="font-mono text-xs font-semibold text-[#5b21b6] tabular-nums">
                    {verified}/{total}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className={`h-full transition-all ${pct === 100 ? 'bg-emerald-600' : 'bg-[#6d28d9]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className={`mt-1.5 text-[11px] font-medium ${pct === 100 ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {pct === 100 ? 'Lengkap terverifikasi' : `${total - verified} jenis menunggu pemeriksaan`}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Filter & Bulk */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#dde3f3]">
            {(
              [
                ['unverified', 'Belum Diverifikasi'],
                ['verified', 'Sudah'],
                ['all', 'Semua'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  statusFilter === k
                    ? 'bg-[#5b21b6] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white/60'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <select
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="all">Semua Ruangan</option>
            {snapshot.ruangan.map((r) => (
              <option key={r.id} value={String(r.id)}>
                {r.nama_ruangan}
              </option>
            ))}
          </select>
        </div>

        {canManage && filtered.some((i) => !i.tanggal_verifikasi) && (
          <button
            type="button"
            disabled={busy}
            onClick={handleVerifyAllVisible}
            className="h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Verifikasi Semua di Daftar
          </button>
        )}
      </div>

      {/* Table */}
      <div className="simsar-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">
            Tidak ada barang pada antrean filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="simsar-thead text-left text-xs font-semibold">
                  <th className="py-3 px-4">Kode</th>
                  <th className="py-3 px-4">Nama Barang</th>
                  <th className="py-3 px-4">Ruangan</th>
                  <th className="py-3 px-4 text-right">Jumlah</th>
                  <th className="py-3 px-4">Kondisi</th>
                  <th className="py-3 px-4">Status Cek</th>
                  {canManage && <th className="py-3 px-4 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {filtered.map((item) => {
                  const room = snapshot.ruangan.find((r) => r.id === item.ruangan_id);
                  const style = KONDISI_STYLES[item.kondisi];
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectItem(item.id)}
                      className="even:bg-[#f6f8fd] hover:bg-[#ede9fe]/60 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {item.kode_inventaris}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{item.nama_barang}</td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                        {room?.nama_ruangan || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{item.jumlah}</td>
                      <td className={`py-2.5 px-4 text-xs font-medium ${style.text}`}>
                        {item.kondisi}
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        {item.tanggal_verifikasi ? (
                          <span className="text-emerald-700">
                            {formatDateId(item.tanggal_verifikasi)}
                          </span>
                        ) : (
                          <span className="text-amber-700 font-medium">Belum</span>
                        )}
                      </td>
                      {canManage && (
                        <td
                          className="py-2.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerifySingle(item.id, item.nama_barang)}
                            className="px-2.5 py-1 rounded border border-slate-300 hover:bg-[#4F39B8] hover:border-[#4F39B8] hover:text-white text-xs font-medium text-slate-700 inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Verifikasi
                          </button>
                        </td>
                      )}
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
