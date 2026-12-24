import { useEffect, useMemo, useRef, useState } from 'react';
import { Barcode, Building2, Package, Search, X } from 'lucide-react';
import type { BootstrapSnapshot } from '../types/simsar';

export type NavPage =
  | 'dashboard'
  | 'inventaris'
  | 'verifikasi'
  | 'barcode'
  | 'bast'
  | 'riwayat'
  | 'ruangan'
  | 'kategori'
  | 'sumber-dana'
  | 'kepemilikan'
  | 'laporan'
  | 'dir'
  | 'users'
  | 'profil-sekolah'
  | 'deployment';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  snapshot: BootstrapSnapshot;
  onSelectItem: (itemId: number, focusUnitId?: number) => void;
  onNavigate: (page: NavPage) => void;
  onFilterRoom: (roomId: number) => void;
}

export function CommandPalette({
  open,
  onClose,
  snapshot,
  onSelectItem,
  onNavigate,
  onFilterRoom,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const q = query.trim().toLowerCase();

  const unitMatches = useMemo(() => {
    if (!q) return [];
    return snapshot.inventaris_unit
      .filter(
        (u) =>
          u.kode_barcode.toLowerCase().includes(q) ||
          u.nomor_seri.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [q, snapshot.inventaris_unit]);

  const itemMatches = useMemo(() => {
    const base = snapshot.inventaris;
    if (!q) return base.slice(0, 6);
    return base
      .filter((i) =>
        [i.kode_inventaris, i.nama_barang, i.merk, i.tipe_model, i.penanggung_jawab]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 8);
  }, [q, snapshot.inventaris]);

  const roomMatches = useMemo(() => {
    if (!q) return snapshot.ruangan.slice(0, 4);
    return snapshot.ruangan
      .filter((r) =>
        `${r.kode_ruangan} ${r.nama_ruangan} ${r.gedung} ${r.unit}`.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [q, snapshot.ruangan]);

  if (!open) return null;

  function handleEnterSubmit() {
    if (unitMatches.length > 0) {
      onSelectItem(unitMatches[0].inventaris_id, unitMatches[0].id);
      onClose();
      return;
    }
    if (itemMatches.length > 0) {
      onSelectItem(itemMatches[0].id);
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/40 flex items-start justify-center pt-[12vh] px-4 animate-backdrop no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 h-14 simsar-hero text-white">
          <Search className="w-4 h-4 text-violet-200 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') handleEnterSubmit();
            }}
            placeholder="Cari nama barang, kode inventaris, barcode unit, atau ruangan..."
            className="flex-1 text-sm bg-transparent text-white placeholder:text-violet-200/75 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-violet-200 hover:text-white p-1 cursor-pointer"
            aria-label="Tutup pencarian"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {unitMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-xs font-medium text-slate-500">
                Unit Barcode Code 128
              </div>
              {unitMatches.map((u) => {
                const parent = snapshot.inventaris.find((i) => i.id === u.inventaris_id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      onSelectItem(u.inventaris_id, u.id);
                      onClose();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-100 flex items-center justify-between text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Barcode className="w-4 h-4 text-[#4F39B8] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-mono font-medium text-slate-900 truncate">
                          {u.kode_barcode}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {parent?.nama_barang || 'Barang'} · {u.kondisi} · {u.status_fisik}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div>
            <div className="px-2.5 py-1 text-xs font-medium text-slate-500">
              Data Inventaris
            </div>
            {itemMatches.length === 0 ? (
              <div className="px-2.5 py-3 text-xs text-slate-500">
                Tidak ada barang yang cocok dengan "{query}".
              </div>
            ) : (
              itemMatches.map((item) => {
                const room = snapshot.ruangan.find((r) => r.id === item.ruangan_id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectItem(item.id);
                      onClose();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-100 flex items-center justify-between text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Package className="w-4 h-4 text-slate-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {item.nama_barang}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          <span className="font-mono">{item.kode_inventaris}</span> ·{' '}
                          {room?.nama_ruangan || '-'} · {item.jumlah} unit
                        </div>
                      </div>
                    </div>
                    <span className="text-xs text-slate-500 shrink-0 ml-2">{item.kondisi}</span>
                  </button>
                );
              })
            )}
          </div>

          {roomMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-xs font-medium text-slate-500">Ruangan</div>
              {roomMatches.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => {
                    onFilterRoom(room.id);
                    onNavigate('inventaris');
                    onClose();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-100 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="text-sm text-slate-800">{room.nama_ruangan}</span>
                  <span className="text-xs text-slate-500 font-mono">{room.kode_ruangan}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span>Mendukung scan langsung barcode USB scanner</span>
          <span>Enter buka hasil · Esc tutup</span>
        </div>
      </div>
    </div>
  );
}
