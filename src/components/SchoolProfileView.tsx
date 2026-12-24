import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { api } from '../lib/api';
import {
  DEFAULT_SCHOOL_PROFILE,
  formatNomorBa,
  type BootstrapSnapshot,
  type SchoolProfile,
} from '../types/simsar';
import { KopSuratResmi } from './KopSuratResmi';

interface SchoolProfileViewProps {
  snapshot: BootstrapSnapshot;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function SchoolProfileView({
  snapshot,
  onSnapshotUpdate,
  onNotify,
}: SchoolProfileViewProps) {
  const [form, setForm] = useState<SchoolProfile>({
    ...DEFAULT_SCHOOL_PROFILE,
    ...(snapshot.school_profile || {}),
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      ...DEFAULT_SCHOOL_PROFILE,
      ...(snapshot.school_profile || {}),
    });
  }, [snapshot.school_profile]);

  const previewBastNo = formatNomorBa(
    form.format_nomor_ba,
    snapshot.berita_acara.length + 1,
    String(new Date().getFullYear())
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveSchoolProfile(form);
      onSnapshotUpdate(res.snapshot);
      onNotify('Profil sekolah & penandatangan resmi berhasil disimpan.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan profil sekolah.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white">
        <div className="text-xs font-medium text-violet-200/90">Administrasi Dokumen Resmi</div>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
          Profil Sekolah &amp; Penandatangan Resmi
        </h1>
        <p className="mt-1 text-sm text-violet-100/85">
          Seluruh perubahan langsung berlaku pada Kop Surat cetak, PDF Laporan Resmi, BAST, Barcode, Riwayat, dan DIR Ruangan.
        </p>
      </div>

      {/* Live Preview Kop Surat */}
      <div className="simsar-card overflow-hidden">
        <div className="px-5 py-3 bg-[#f3f5fc] border-b border-indigo-950/10 flex items-center justify-between">
          <h2 className="text-xs font-bold text-[#1e1145]">Pratinjau Langsung Kop Surat Resmi</h2>
          <span className="text-[11px] text-slate-500">Otomatis mengikuti isian di bawah</span>
        </div>
        <div className="p-5 bg-white">
          <KopSuratResmi profile={form} />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Letterhead Identity */}
        <div className="simsar-card overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10">
            <h2 className="text-sm font-bold text-[#1e1145]">Identitas Kop Surat</h2>
          </div>
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Instansi Baris 1 *</label>
              <input
                type="text"
                required
                value={form.instansi_baris_1}
                onChange={(e) => setForm((f) => ({ ...f, instansi_baris_1: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Instansi Baris 2</label>
              <input
                type="text"
                value={form.instansi_baris_2}
                onChange={(e) => setForm((f) => ({ ...f, instansi_baris_2: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Sekolah *</label>
              <input
                type="text"
                required
                value={form.nama_sekolah}
                onChange={(e) => setForm((f) => ({ ...f, nama_sekolah: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Kota / Kecamatan pada Tanda Tangan
              </label>
              <input
                type="text"
                value={form.kota_dokumen}
                onChange={(e) => setForm((f) => ({ ...f, kota_dokumen: e.target.value }))}
                placeholder="Geger"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Alamat Lengkap</label>
              <input
                type="text"
                value={form.alamat}
                onChange={(e) => setForm((f) => ({ ...f, alamat: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Telepon, Email &amp; Website
              </label>
              <input
                type="text"
                value={form.kontak}
                onChange={(e) => setForm((f) => ({ ...f, kontak: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Signatories */}
        <div className="simsar-card overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10">
            <h2 className="text-sm font-bold text-[#1e1145]">Pejabat &amp; Penandatangan Resmi</h2>
          </div>
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Kepala Sekolah</label>
              <input
                type="text"
                value={form.kepala_sekolah_nama}
                onChange={(e) => setForm((f) => ({ ...f, kepala_sekolah_nama: e.target.value }))}
                placeholder="Kosongkan jika ingin garis tanda tangan manual"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">NIP Kepala Sekolah</label>
              <input
                type="text"
                value={form.kepala_sekolah_nip}
                onChange={(e) => setForm((f) => ({ ...f, kepala_sekolah_nip: e.target.value }))}
                placeholder="19xxxxxxxxxxxxxx"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Waka Sarpras</label>
              <input
                type="text"
                value={form.waka_sarpras_nama}
                onChange={(e) => setForm((f) => ({ ...f, waka_sarpras_nama: e.target.value }))}
                placeholder="Opsional (ditampilkan pada DIR ruangan)"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">NIP Waka Sarpras</label>
              <input
                type="text"
                value={form.waka_sarpras_nip}
                onChange={(e) => setForm((f) => ({ ...f, waka_sarpras_nip: e.target.value }))}
                placeholder="19xxxxxxxxxxxxxx"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Nama Pengurus Barang / Sarpras
              </label>
              <input
                type="text"
                value={form.pengurus_barang_nama}
                onChange={(e) => setForm((f) => ({ ...f, pengurus_barang_nama: e.target.value }))}
                placeholder="Ditampilkan pada Laporan Resmi & fallback DIR"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">NIP Pengurus Barang</label>
              <input
                type="text"
                value={form.pengurus_barang_nip}
                onChange={(e) => setForm((f) => ({ ...f, pengurus_barang_nip: e.target.value }))}
                placeholder="19xxxxxxxxxxxxxx"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white font-mono"
              />
            </div>
          </div>
        </div>

        {/* Document Format */}
        <div className="simsar-card overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10">
            <h2 className="text-sm font-bold text-[#1e1145]">Format Nomor Surat &amp; Catatan DIR</h2>
          </div>
          <div className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Format Nomor BAST (gunakan <span className="font-mono">{'{seq}'}</span> &amp;{' '}
                  <span className="font-mono">{'{year}'}</span>)
                </label>
                <input
                  type="text"
                  required
                  value={form.format_nomor_ba}
                  onChange={(e) => setForm((f) => ({ ...f, format_nomor_ba: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white font-mono"
                />
              </div>
              <div className="h-9 px-3 rounded-lg bg-[#ede9fe] text-[#3b1578] flex items-center gap-2 font-mono font-semibold">
                <span className="text-[11px] font-sans font-medium text-[#5b21b6]">Contoh:</span>
                {previewBastNo}
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Catatan Kaki Daftar Inventaris Ruangan (DIR)
              </label>
              <textarea
                rows={2}
                value={form.catatan_kaki_dir}
                onChange={(e) => setForm((f) => ({ ...f, catatan_kaki_dir: e.target.value }))}
                className="w-full p-3 rounded-lg border border-slate-300 bg-[#f6f8fd] focus:bg-white"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => setForm({ ...DEFAULT_SCHOOL_PROFILE })}
            className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Default SMKN 1 Geger
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-5 rounded-xl bg-gradient-to-r from-[#5b21b6] to-[#7c3aed] hover:from-[#4c1d95] hover:to-[#6d28d9] disabled:opacity-55 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan Pengaturan
          </button>
        </div>
      </form>
    </div>
  );
}
