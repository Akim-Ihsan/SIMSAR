export type UserRole = 'admin' | 'operator' | 'pimpinan';

export type KondisiBarang = 'Baik' | 'Rusak Ringan' | 'Rusak Berat';
export type StatusFisik = 'Ada' | 'Hilang';
export type StatusInventaris = 'Aktif' | 'Tidak Aktif' | 'Dihapuskan';
export type ModePelacakan = 'unit' | 'kolektif';
export type JenisFoto = 'utama' | 'serial' | 'kerusakan';
export type JenisSerahTerima =
  | 'Inventaris Baru'
  | 'Alih Penanggung Jawab'
  | 'Pengembalian'
  | 'Perpindahan Lokasi';
export type StatusBast = 'Draft' | 'Disahkan';

export interface UserAccount {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Ruangan {
  id: number;
  kode_ruangan: string;
  nama_ruangan: string;
  gedung: string;
  unit: string;
  penanggung_jawab: string;
  keterangan: string;
  aktif: boolean;
  created_at: string;
  updated_at: string;
}

export interface Kategori {
  id: number;
  kode_kategori: string;
  nama_kategori: string;
  keterangan: string;
  aktif: boolean;
  created_at: string;
  updated_at: string;
}

export interface SumberDana {
  id: number;
  kode_sumber_dana: string;
  nama_sumber_dana: string;
  keterangan: string;
  aktif: boolean;
  created_at: string;
  updated_at: string;
}

export interface Kepemilikan {
  id: number;
  nama_kepemilikan: string;
  keterangan: string;
  aktif: boolean;
  created_at: string;
  updated_at: string;
}

export interface Inventaris {
  id: number;
  kode_inventaris: string;
  nama_barang: string;
  kategori_id: number;
  merk: string;
  tipe_model: string;
  nomor_seri: string;
  jumlah: number;
  jumlah_baik: number;
  jumlah_rusak_ringan: number;
  jumlah_rusak_berat: number;
  ruangan_id: number;
  penanggung_jawab: string;
  tahun_perolehan: number;
  tanggal_perolehan: string;
  sumber_dana_id: number | null;
  nilai_perolehan: number;
  kepemilikan_id: number | null;
  kondisi: KondisiBarang;
  status_fisik: StatusFisik;
  status_inventaris: StatusInventaris;
  mode_pelacakan: ModePelacakan;
  tanggal_verifikasi: string | null;
  verified_by: number | null;
  keterangan: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface InventarisUnit {
  id: number;
  inventaris_id: number;
  kode_barcode: string;
  nomor_urut: number;
  nomor_seri: string;
  kondisi: KondisiBarang;
  status_fisik: StatusFisik;
  ruangan_id: number;
  penanggung_jawab: string;
  catatan: string;
  tanggal_verifikasi: string | null;
  verified_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface InventarisFoto {
  id: number;
  inventaris_id: number;
  file_path: string;
  jenis: JenisFoto;
  keterangan: string;
  uploaded_by: number | null;
  created_at: string;
}

export interface InventarisVerifikasi {
  id: number;
  inventaris_id: number;
  unit_id: number | null;
  tanggal: string;
  kondisi: KondisiBarang;
  status_fisik: StatusFisik;
  ruangan_id: number;
  catatan: string;
  verified_by: number | null;
  created_at: string;
}

export interface BeritaAcaraDetail {
  id: number;
  berita_acara_id: number;
  inventaris_id: number;
  jumlah: number;
  kondisi: KondisiBarang;
  keterangan: string;
  created_at: string;
}

export interface BeritaAcara {
  id: number;
  nomor_ba: string;
  tanggal: string;
  jenis_serah_terima: JenisSerahTerima;
  pihak_pertama_nama: string;
  pihak_pertama_jabatan: string;
  pihak_kedua_nama: string;
  pihak_kedua_jabatan: string;
  ruangan_asal_id: number | null;
  ruangan_tujuan_id: number | null;
  status: StatusBast;
  keterangan: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface InventarisRiwayat {
  id: number;
  inventaris_id: number;
  berita_acara_id: number | null;
  jenis_transaksi: string;
  pj_lama: string;
  pj_baru: string;
  ruangan_lama_id: number | null;
  ruangan_baru_id: number | null;
  jumlah: number;
  kondisi: KondisiBarang;
  tanggal: string;
  keterangan: string;
  created_by: number | null;
  created_at: string;
}

export interface BarcodeSequence {
  key: string; // e.g. "BOS-2026"
  kode_sumber_dana: string;
  tahun: number;
  last_number: number;
}

export interface SchoolProfile {
  instansi_baris_1: string;
  instansi_baris_2: string;
  nama_sekolah: string;
  alamat: string;
  kontak: string;
  kota_dokumen: string;
  kepala_sekolah_nama: string;
  kepala_sekolah_nip: string;
  waka_sarpras_nama: string;
  waka_sarpras_nip: string;
  pengurus_barang_nama: string;
  pengurus_barang_nip: string;
  format_nomor_ba: string;
  catatan_kaki_dir: string;
}

export const DEFAULT_SCHOOL_PROFILE: SchoolProfile = {
  instansi_baris_1: 'Pemerintah Provinsi Jawa Timur',
  instansi_baris_2: 'Dinas Pendidikan',
  nama_sekolah: 'SMK Negeri 1 Geger',
  alamat: 'Desa Nglandung, Geger, Kab. Madiun, Jawa Timur 63171',
  kontak: 'Telepon (0351) 366099, smkn1geger.kab.madiun@gmail.com, www.smkn1geger.sch.id',
  kota_dokumen: 'Geger',
  kepala_sekolah_nama: '',
  kepala_sekolah_nip: '',
  waka_sarpras_nama: '',
  waka_sarpras_nip: '',
  pengurus_barang_nama: '',
  pengurus_barang_nip: '',
  format_nomor_ba: 'BAST/{seq}/SARPRAS/{year}',
  catatan_kaki_dir:
    'Dilarang memindahkan, merusak, atau mengubah label barang inventaris ruangan tanpa izin tertulis dari Pengurus Barang / Waka Sarpras.',
};

export function formatNomorBa(template: string, seq: number, year: string): string {
  const safeTemplate = (template || '').trim() || DEFAULT_SCHOOL_PROFILE.format_nomor_ba;
  return safeTemplate
    .replaceAll('{seq}', String(seq).padStart(3, '0'))
    .replaceAll('{year}', year);
}

export interface BootstrapSnapshot {
  school_profile: SchoolProfile;
  users: UserAccount[];
  ruangan: Ruangan[];
  kategori: Kategori[];
  sumber_dana: SumberDana[];
  kepemilikan: Kepemilikan[];
  inventaris: Inventaris[];
  inventaris_unit: InventarisUnit[];
  inventaris_foto: InventarisFoto[];
  inventaris_verifikasi: InventarisVerifikasi[];
  berita_acara: BeritaAcara[];
  berita_acara_detail: BeritaAcaraDetail[];
  inventaris_riwayat: InventarisRiwayat[];
  barcode_sequences: BarcodeSequence[];
  stats: {
    totalJenis: number;
    totalUnit: number;
    totalBarcodeUnit: number;
    totalRuanganAktif: number;
    totalNilaiPerolehan: number;
    totalBaik: number;
    totalRusakRingan: number;
    totalRusakBerat: number;
    totalHilang: number;
    belumVerifikasi: number;
    sudahVerifikasi: number;
    dataBelumLengkap: number;
  };
}

export interface AuthStatusResponse {
  needsBootstrap: boolean;
  envPasscodeConfigured: boolean;
}

export interface AuthSessionResponse {
  token: string;
  user: UserAccount;
}

export function computeKondisi(
  jumlahRusakRingan: number,
  jumlahRusakBerat: number
): KondisiBarang {
  if (jumlahRusakBerat > 0) return 'Rusak Berat';
  if (jumlahRusakRingan > 0) return 'Rusak Ringan';
  return 'Baik';
}

export interface DataQualityIssue {
  field: string;
  label: string;
}

export function getInventarisQualityIssues(
  item: Inventaris,
  units: InventarisUnit[]
): DataQualityIssue[] {
  const issues: DataQualityIssue[] = [];
  if (!item.merk.trim()) issues.push({ field: 'merk', label: 'Merk kosong' });
  if (!item.tipe_model.trim()) issues.push({ field: 'tipe_model', label: 'Tipe/model kosong' });
  if (item.mode_pelacakan === 'unit') {
    const itemUnits = units.filter((u) => u.inventaris_id === item.id);
    if (itemUnits.length < item.jumlah) {
      issues.push({
        field: 'unit_barcode',
        label: `Barcode belum lengkap (${itemUnits.length}/${item.jumlah})`,
      });
    }
    const missingSn = itemUnits.filter((u) => !u.nomor_seri.trim()).length;
    if (missingSn > 0 && !item.nomor_seri.trim()) {
      issues.push({ field: 'nomor_seri', label: `${missingSn} unit tanpa no. seri` });
    }
  } else if (!item.nomor_seri.trim() && item.nilai_perolehan >= 1_000_000) {
    issues.push({ field: 'nomor_seri', label: 'No. seri kosong' });
  }
  if (!item.kepemilikan_id) issues.push({ field: 'kepemilikan_id', label: 'Kepemilikan belum dipilih' });
  if (!item.sumber_dana_id) issues.push({ field: 'sumber_dana_id', label: 'Sumber dana belum dipilih' });
  if (!item.penanggung_jawab.trim()) issues.push({ field: 'penanggung_jawab', label: 'PJ kosong' });
  if (!item.tanggal_verifikasi) issues.push({ field: 'verifikasi', label: 'Belum diverifikasi' });
  return issues;
}

export const KONDISI_STYLES: Record<KondisiBarang, { text: string; bg: string; dot: string }> = {
  Baik: {
    text: 'text-emerald-700',
    bg: 'bg-emerald-50',
    dot: 'bg-emerald-600',
  },
  'Rusak Ringan': {
    text: 'text-amber-700',
    bg: 'bg-amber-50',
    dot: 'bg-amber-500',
  },
  'Rusak Berat': {
    text: 'text-red-700',
    bg: 'bg-red-50',
    dot: 'bg-red-600',
  },
};

export function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function formatDateId(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}
