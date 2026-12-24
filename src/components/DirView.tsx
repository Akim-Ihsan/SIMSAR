import { useEffect, useMemo, useState } from 'react';
import { Building2, FileDown, Printer } from 'lucide-react';
import { downloadDirPdf } from '../lib/pdf';
import { DEFAULT_SCHOOL_PROFILE, formatDateId, type BootstrapSnapshot } from '../types/simsar';
import { KopSuratResmi } from './KopSuratResmi';

interface DirViewProps {
  snapshot: BootstrapSnapshot;
  initialRoomId?: number | null;
  onClearInitialRoom?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function DirView({
  snapshot,
  initialRoomId,
  onClearInitialRoom,
  onNotify,
}: DirViewProps) {
  const activeRooms = useMemo(
    () => snapshot.ruangan.filter((r) => r.aktif).sort((a, b) => a.nama_ruangan.localeCompare(b.nama_ruangan)),
    [snapshot.ruangan]
  );

  const [selectedRoomId, setSelectedRoomId] = useState<number>(() => {
    if (initialRoomId && snapshot.ruangan.some((r) => r.id === initialRoomId)) {
      return initialRoomId;
    }
    return activeRooms[0]?.id ?? snapshot.ruangan[0]?.id ?? 0;
  });
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (initialRoomId && snapshot.ruangan.some((r) => r.id === initialRoomId)) {
      setSelectedRoomId(initialRoomId);
      onClearInitialRoom?.();
    }
  }, [initialRoomId, snapshot.ruangan, onClearInitialRoom]);

  const room = snapshot.ruangan.find((r) => r.id === selectedRoomId) || activeRooms[0] || null;
  const profile = { ...DEFAULT_SCHOOL_PROFILE, ...(snapshot.school_profile || {}) };
  const todayStr = formatDateId(new Date().toISOString());

  const items = useMemo(
    () =>
      room
        ? snapshot.inventaris
            .filter((i) => i.ruangan_id === room.id)
            .sort((a, b) => a.nama_barang.localeCompare(b.nama_barang))
        : [],
    [room, snapshot.inventaris]
  );

  const summary = useMemo(
    () => ({
      jenis: items.length,
      totalUnit: items.reduce((s, i) => s + i.jumlah, 0),
      baik: items.reduce((s, i) => s + i.jumlah_baik, 0),
      rr: items.reduce((s, i) => s + i.jumlah_rusak_ringan, 0),
      rb: items.reduce((s, i) => s + i.jumlah_rusak_berat, 0),
    }),
    [items]
  );

  async function handleDownloadPdf() {
    if (!room) return;
    setDownloading(true);
    try {
      const filename = await downloadDirPdf(snapshot, room);
      onNotify(`PDF DIR resmi berhasil diunduh (${filename}).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat PDF DIR.', 'error');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Dokumen Ruangan Resmi</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Daftar Inventaris Ruangan (DIR)
          </h1>
          <p className="mt-1 text-sm text-violet-100/85">
            Cetak poster A4 resmi untuk ditempel di pintu ruang kelas, laboratorium, atau bengkel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!room}
            onClick={() => {
              onNotify('Membuka dialog cetak browser...', 'success');
              window.print();
            }}
            className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 disabled:opacity-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak DIR
          </button>
          <button
            type="button"
            disabled={!room || downloading}
            onClick={() => void handleDownloadPdf()}
            className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            {downloading ? 'Membuat PDF...' : 'Unduh PDF DIR'}
          </button>
        </div>
      </div>

      {/* Room Picker */}
      <div className="simsar-card p-4 flex flex-col sm:flex-row sm:items-center gap-3 no-print">
        <div className="flex items-center gap-2 text-xs font-bold text-[#1e1145] shrink-0">
          <Building2 className="w-4 h-4 text-[#5b21b6]" />
          Pilih Ruangan:
        </div>
        <select
          value={selectedRoomId}
          onChange={(e) => setSelectedRoomId(Number(e.target.value))}
          className="flex-1 max-w-md h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white text-xs font-semibold text-slate-900"
        >
          {snapshot.ruangan.map((r) => {
            const count = snapshot.inventaris.filter((i) => i.ruangan_id === r.id).length;
            return (
              <option key={r.id} value={r.id}>
                {r.kode_ruangan} — {r.nama_ruangan} ({count} jenis barang){!r.aktif ? ' [Nonaktif]' : ''}
              </option>
            );
          })}
        </select>
        {room && (
          <div className="text-xs text-slate-600 tabular-nums sm:ml-auto">
            <strong>{summary.jenis}</strong> jenis · <strong>{summary.totalUnit}</strong> unit
          </div>
        )}
      </div>

      {!room ? (
        <div className="simsar-card p-10 text-center text-sm text-slate-500">
          Belum ada ruangan yang terdaftar di Master Data.
        </div>
      ) : (
        <div className="simsar-card p-6 lg:p-8 print-surface space-y-5">
          <KopSuratResmi profile={profile} />

          <div className="text-center -mt-1">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-wide uppercase text-slate-900">
              Daftar Inventaris Ruangan (DIR)
            </h2>
            <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
              {profile.nama_sekolah} · Dicetak tanggal {todayStr}
            </div>
          </div>

          {/* Room Identity Table */}
          <div className="overflow-x-auto print-overflow-visible">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <tbody>
                <tr>
                  <th className="w-40 py-2 px-3 bg-slate-100 text-left font-bold text-slate-800 border border-slate-400">
                    Nama Ruangan
                  </th>
                  <td className="py-2 px-3 font-bold text-slate-900 border border-slate-400">
                    {room.nama_ruangan}{' '}
                    <span className="font-mono font-semibold text-slate-600">({room.kode_ruangan})</span>
                  </td>
                  <th className="w-36 py-2 px-3 bg-slate-100 text-left font-bold text-slate-800 border border-slate-400">
                    Gedung / Unit
                  </th>
                  <td className="py-2 px-3 text-slate-800 border border-slate-400">
                    {[room.gedung, room.unit].filter(Boolean).join(' · ') || '-'}
                  </td>
                </tr>
                <tr>
                  <th className="py-2 px-3 bg-slate-100 text-left font-bold text-slate-800 border border-slate-400">
                    Penanggung Jawab
                  </th>
                  <td className="py-2 px-3 text-slate-900 border border-slate-400">
                    {room.penanggung_jawab || '-'}
                  </td>
                  <th className="py-2 px-3 bg-slate-100 text-left font-bold text-slate-800 border border-slate-400">
                    Ringkasan Unit
                  </th>
                  <td className="py-2 px-3 text-slate-900 border border-slate-400 tabular-nums">
                    <strong>{summary.jenis}</strong> jenis · <strong>{summary.totalUnit}</strong> unit (Baik:{' '}
                    {summary.baik} · RR: {summary.rr} · RB: {summary.rb})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Items Table */}
          <div className="overflow-x-auto print-overflow-visible">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="simsar-thead text-left font-semibold">
                  <th className="py-2 px-2 text-center border border-slate-400 w-9">No</th>
                  <th className="py-2 px-2 border border-slate-400">Kode</th>
                  <th className="py-2 px-2 border border-slate-400">Nama Barang</th>
                  <th className="py-2 px-2 border border-slate-400">Kategori</th>
                  <th className="py-2 px-2 border border-slate-400">Merk / Tipe</th>
                  <th className="py-2 px-2 text-center border border-slate-400">Thn</th>
                  <th className="py-2 px-2 text-center border border-slate-400">Jml</th>
                  <th className="py-2 px-2 text-center border border-slate-400">B</th>
                  <th className="py-2 px-2 text-center border border-slate-400">RR</th>
                  <th className="py-2 px-2 text-center border border-slate-400">RB</th>
                  <th className="py-2 px-2 border border-slate-400">Kode Barcode / Ket.</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-500 border border-slate-400">
                      Belum ada barang inventaris yang tercatat di ruangan ini.
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => {
                    const units = snapshot.inventaris_unit.filter((u) => u.inventaris_id === item.id);
                    const firstBc = units[0]?.kode_barcode || '';
                    const lastBc = units.length > 1 ? units[units.length - 1]?.kode_barcode : '';
                    const kat = snapshot.kategori.find((k) => k.id === item.kategori_id)?.nama_kategori || '-';
                    const merkTipe = [item.merk, item.tipe_model].filter(Boolean).join(' ') || '-';
                    return (
                      <tr key={item.id} className="even:bg-[#f6f8fd] print:even:bg-transparent">
                        <td className="py-1.5 px-2 text-center border border-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-[11px] font-medium border border-slate-400 whitespace-nowrap">
                          {item.kode_inventaris}
                        </td>
                        <td className="py-1.5 px-2 font-medium text-slate-900 border border-slate-400">
                          {item.nama_barang}
                        </td>
                        <td className="py-1.5 px-2 text-slate-700 border border-slate-400">{kat}</td>
                        <td className="py-1.5 px-2 text-slate-700 border border-slate-400">{merkTipe}</td>
                        <td className="py-1.5 px-2 text-center font-mono border border-slate-400 tabular-nums">
                          {item.tahun_perolehan}
                        </td>
                        <td className="py-1.5 px-2 text-center font-bold border border-slate-400 tabular-nums">
                          {item.jumlah}
                        </td>
                        <td className="py-1.5 px-2 text-center text-emerald-700 print:text-slate-900 border border-slate-400 tabular-nums">
                          {item.jumlah_baik}
                        </td>
                        <td className="py-1.5 px-2 text-center text-amber-700 print:text-slate-900 border border-slate-400 tabular-nums">
                          {item.jumlah_rusak_ringan}
                        </td>
                        <td className="py-1.5 px-2 text-center text-rose-700 print:text-slate-900 border border-slate-400 tabular-nums">
                          {item.jumlah_rusak_berat}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-[10.5px] text-slate-700 border border-slate-400">
                          {firstBc
                            ? lastBc && lastBc !== firstBc
                              ? `${firstBc} s.d. ${lastBc}`
                              : firstBc
                            : item.keterangan || '-'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {profile.catatan_kaki_dir && (
            <p className="text-[11px] italic text-slate-600 leading-relaxed">
              <strong>Catatan:</strong> {profile.catatan_kaki_dir}
            </p>
          )}

          {/* 3-column signature block */}
          <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-6 pt-6 text-center text-xs">
            <div>
              <div>Mengetahui,</div>
              <div>Kepala {profile.nama_sekolah}</div>
              <div className="h-16" />
              <div className="font-bold underline">
                {profile.kepala_sekolah_nama.trim() || '( __________________________ )'}
              </div>
              <div>
                {profile.kepala_sekolah_nip.trim()
                  ? `NIP. ${profile.kepala_sekolah_nip.trim()}`
                  : 'NIP. ________________________'}
              </div>
            </div>
            <div>
              <div>Waka Sarpras / Pengurus Barang,</div>
              <div>{profile.nama_sekolah}</div>
              <div className="h-16" />
              <div className="font-bold underline">
                {profile.waka_sarpras_nama.trim() ||
                  profile.pengurus_barang_nama.trim() ||
                  '( __________________________ )'}
              </div>
              <div>
                {profile.waka_sarpras_nama.trim()
                  ? profile.waka_sarpras_nip.trim()
                    ? `NIP. ${profile.waka_sarpras_nip.trim()}`
                    : 'NIP. ________________________'
                  : profile.pengurus_barang_nip.trim()
                    ? `NIP. ${profile.pengurus_barang_nip.trim()}`
                    : 'NIP. ________________________'}
              </div>
            </div>
            <div>
              <div>
                {profile.kota_dokumen || 'Geger'}, {todayStr}
              </div>
              <div>Penanggung Jawab Ruangan</div>
              <div className="h-16" />
              <div className="font-bold underline">
                {room.penanggung_jawab.trim() || '( __________________________ )'}
              </div>
              <div>NIP. ________________________</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
