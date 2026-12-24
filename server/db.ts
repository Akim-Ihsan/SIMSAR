import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  BarcodeSequence,
  BeritaAcara,
  BeritaAcaraDetail,
  BootstrapSnapshot,
  Inventaris,
  InventarisFoto,
  InventarisRiwayat,
  InventarisUnit,
  InventarisVerifikasi,
  Kategori,
  Kepemilikan,
  KondisiBarang,
  Ruangan,
  SchoolProfile,
  SumberDana,
  UserAccount,
  UserRole,
} from '../src/types/simsar';
import { computeKondisi, DEFAULT_SCHOOL_PROFILE, getInventarisQualityIssues } from '../src/types/simsar';

export interface StoredUser extends UserAccount {
  password_hash: string;
}

export interface SimsarDatabase {
  meta: {
    version: number;
    nextIds: Record<string, number>;
    inventaris_seq_year: Record<string, number>;
  };
  users: StoredUser[];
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
  school_profile?: SchoolProfile;
}

function tryEnsureWritableDir(dir: string): boolean {
  try {
    const resolved = path.resolve(dir);
    if (!fs.existsSync(resolved)) {
      fs.mkdirSync(resolved, { recursive: true });
    }
    const uploads = path.resolve(resolved, 'uploads');
    if (!fs.existsSync(uploads)) {
      fs.mkdirSync(uploads, { recursive: true });
    }
    const probe = path.resolve(resolved, `.write-probe-${process.pid}`);
    fs.writeFileSync(probe, '');
    fs.rmSync(probe, { force: true });
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
      return false;
    }
    throw err;
  }
}

function resolveDataDir(): string {
  const candidates = [
    process.env.SIMSAR_DATA_DIR?.trim(),
    path.resolve(process.cwd(), 'data'),
    path.resolve(os.tmpdir(), 'simsar-data'),
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (tryEnsureWritableDir(resolved)) {
      if (process.env.SIMSAR_DATA_DIR && resolved !== path.resolve(process.env.SIMSAR_DATA_DIR)) {
        console.warn(
          `SIMSAR_DATA_DIR "${process.env.SIMSAR_DATA_DIR}" is not writable; using fallback "${resolved}".`
        );
      }
      return resolved;
    }
  }
  throw new Error('Tidak dapat menemukan direktori penyimpanan yang dapat ditulis untuk SIMSAR.');
}

export const DATA_DIR = resolveDataDir();
export const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
export const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');
export const DB_FILE = path.resolve(DATA_DIR, 'simsar-store.json');

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function createInitialDb(): SimsarDatabase {
  const ts = nowIso();

  const kategoriSeed: Array<[string, string, string]> = [
    ['AV', 'Audio Visual', 'Proyektor, sound system, kamera, layar'],
    ['BERSIH', 'Peralatan Kebersihan', 'Alat kebersihan lingkungan sekolah'],
    ['BUKU', 'Buku/Perpustakaan', 'Koleksi buku teks dan referensi'],
    ['ELEK', 'Elektronik', 'Perangkat elektronik umum & pendingin ruangan'],
    ['FURN', 'Furniture', 'Meja, kursi, lemari, rak arsip'],
    ['KANTOR', 'Peralatan Kantor', 'Mesin ketik, printer, scanner, alat administrasi'],
    ['KEND', 'Kendaraan', 'Kendaraan operasional sekolah'],
    ['KOMJAR', 'Komputer & Jaringan', 'PC, laptop, server, router, access point, switch'],
    ['LAB', 'Alat Laboratorium', 'Peralatan lab sains dan pengukuran'],
    ['LAIN', 'Lainnya', 'Barang inventaris di luar kategori utama'],
    ['MESIN', 'Mesin', 'Mesin praktik bengkel dan produksi'],
    ['OR', 'Alat Olahraga', 'Peralatan pendidikan jasmani dan olahraga'],
    ['PRAKTIK', 'Peralatan Praktik', 'Perangkat kejuruan dan bengkel siswa'],
  ];

  const sumberDanaSeed: Array<[string, string, string]> = [
    ['BOS', 'BOSP', 'Bantuan Operasional Satuan Pendidikan'],
    ['BPOPP', 'BPOPP', 'Biaya Penunjang Operasional Penyelenggaraan Pendidikan'],
    ['APBD', 'APBD', 'Anggaran Pendapatan dan Belanja Daerah'],
    ['APBN', 'APBN', 'Anggaran Pendapatan dan Belanja Negara'],
    ['DAK', 'DAK', 'Dana Alokasi Khusus Fisik Pendidikan'],
    ['KMT', 'Komite', 'Sumbangan/dukungan Komite Sekolah'],
    ['HBH', 'Hibah', 'Hibah dari pihak ketiga/DUDI'],
    ['BP', 'Bantuan Pemerintah', 'Program bantuan pemerintah pusat/provinsi'],
    ['DNS', 'Donasi', 'Donasi alumni/masyarakat'],
    ['LAIN', 'Lainnya', 'Sumber dana sah lainnya'],
    ['TDK', 'Tidak Diketahui', 'Sumber dana awal belum terdokumentasi'],
  ];

  const kepemilikanSeed: Array<[string, string]> = [
    ['Milik Sekolah', 'Aset milik resmi SMK Negeri 1 Geger'],
    ['Hibah', 'Aset diterima melalui naskah hibah'],
    ['Pinjaman', 'Aset pinjam pakai instansi lain'],
    ['Titipan', 'Aset titipan sementara'],
    ['Lainnya', 'Status kepemilikan lain'],
    ['Tidak Diketahui', 'Status kepemilikan belum terverifikasi'],
  ];

  const ruanganSeed: Array<[string, string, string, string, string]> = [
    ['R-TKJ-01', 'Lab TKJ 1', 'Gedung Utama', 'TKJ', ''],
    ['R-TU-01', 'Ruang Tata Usaha', 'Gedung Utama', 'Administrasi', ''],
    ['R-UKS-01', 'Ruang UKS', 'Gedung B', 'Kesiswaan', ''],
    ['R-PERPUS', 'Perpustakaan', 'Gedung Utama', 'Perpustakaan', ''],
    ['R-GUDANG', 'Gudang Sarpras', 'Gedung C', 'Sarpras', ''],
  ];

  return {
    meta: {
      version: 1,
      nextIds: {
        users: 1,
        ruangan: ruanganSeed.length + 1,
        kategori: kategoriSeed.length + 1,
        sumber_dana: sumberDanaSeed.length + 1,
        kepemilikan: kepemilikanSeed.length + 1,
        inventaris: 1,
        inventaris_unit: 1,
        inventaris_foto: 1,
        inventaris_verifikasi: 1,
        berita_acara: 1,
        berita_acara_detail: 1,
        inventaris_riwayat: 1,
      },
      inventaris_seq_year: {},
    },
    users: [],
    ruangan: ruanganSeed.map(([kode, nama, gedung, unit, pj], idx) => ({
      id: idx + 1,
      kode_ruangan: kode,
      nama_ruangan: nama,
      gedung,
      unit,
      penanggung_jawab: pj,
      keterangan: '',
      aktif: true,
      created_at: ts,
      updated_at: ts,
    })),
    kategori: kategoriSeed.map(([kode, nama, ket], idx) => ({
      id: idx + 1,
      kode_kategori: kode,
      nama_kategori: nama,
      keterangan: ket,
      aktif: true,
      created_at: ts,
      updated_at: ts,
    })),
    sumber_dana: sumberDanaSeed.map(([kode, nama, ket], idx) => ({
      id: idx + 1,
      kode_sumber_dana: kode,
      nama_sumber_dana: nama,
      keterangan: ket,
      aktif: true,
      created_at: ts,
      updated_at: ts,
    })),
    kepemilikan: kepemilikanSeed.map(([nama, ket], idx) => ({
      id: idx + 1,
      nama_kepemilikan: nama,
      keterangan: ket,
      aktif: true,
      created_at: ts,
      updated_at: ts,
    })),
    inventaris: [],
    inventaris_unit: [],
    inventaris_foto: [],
    inventaris_verifikasi: [],
    berita_acara: [],
    berita_acara_detail: [],
    inventaris_riwayat: [],
    barcode_sequences: [],
    school_profile: { ...DEFAULT_SCHOOL_PROFILE },
  };
}

let cachedDb: SimsarDatabase | null = null;

export function getDb(): SimsarDatabase {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    persistDb(initial);
    cachedDb = initial;
    return cachedDb;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  cachedDb = JSON.parse(raw) as SimsarDatabase;
  return cachedDb;
}

export function persistDb(db: SimsarDatabase): void {
  ensureDirs();
  const tmpFile = `${DB_FILE}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
}

export function nextId(db: SimsarDatabase, table: string): number {
  const current = db.meta.nextIds[table] || 1;
  db.meta.nextIds[table] = current + 1;
  return current;
}

export function nextKodeInventaris(db: SimsarDatabase, tahun: number): string {
  const key = String(tahun);
  const next = (db.meta.inventaris_seq_year[key] || 0) + 1;
  db.meta.inventaris_seq_year[key] = next;
  return `INV-${tahun}-${String(next).padStart(6, '0')}`;
}

/**
 * Generates agreed Code 128 barcode format: [Sumber Dana]-[Tahun]-INV-[Nomor Unik]
 * Numbers are strictly monotonic and NEVER reused even after deletion.
 */
export function nextBarcode(
  db: SimsarDatabase,
  sumberDanaKode: string,
  tahun: number
): string {
  const cleanKode = (sumberDanaKode || 'TDK').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'TDK';
  const key = `${cleanKode}-${tahun}`;
  let seq = db.barcode_sequences.find((s) => s.key === key);
  if (!seq) {
    seq = {
      key,
      kode_sumber_dana: cleanKode,
      tahun,
      last_number: 0,
    };
    db.barcode_sequences.push(seq);
  }
  seq.last_number += 1;
  return `${cleanKode}-${tahun}-INV-${String(seq.last_number).padStart(5, '0')}`;
}

export function sanitizeUser(u: StoredUser): UserAccount {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    created_at: u.created_at,
    updated_at: u.updated_at,
  };
}

export function buildSnapshot(db: SimsarDatabase, requesterRole: UserRole): BootstrapSnapshot {
  const activeItems = db.inventaris.filter((i) => i.status_inventaris === 'Aktif');
  const totalUnit = activeItems.reduce((acc, i) => acc + i.jumlah, 0);
  const totalNilaiPerolehan = activeItems.reduce((acc, i) => acc + i.nilai_perolehan, 0);
  const totalBaik = activeItems.reduce((acc, i) => acc + i.jumlah_baik, 0);
  const totalRusakRingan = activeItems.reduce((acc, i) => acc + i.jumlah_rusak_ringan, 0);
  const totalRusakBerat = activeItems.reduce((acc, i) => acc + i.jumlah_rusak_berat, 0);
  const totalHilang = activeItems
    .filter((i) => i.status_fisik === 'Hilang')
    .reduce((acc, i) => acc + i.jumlah, 0);
  const sudahVerifikasi = activeItems.filter((i) => Boolean(i.tanggal_verifikasi)).length;
  const belumVerifikasi = activeItems.length - sudahVerifikasi;
  const dataBelumLengkap = activeItems.filter(
    (i) => getInventarisQualityIssues(i, db.inventaris_unit).length > 0
  ).length;

  // Hide user directory emails/details from non-admin except basic names for audit reference
  const users: UserAccount[] =
    requesterRole === 'admin'
      ? db.users.map(sanitizeUser)
      : db.users.map((u) => ({
          ...sanitizeUser(u),
          email: '',
        }));

  return {
    school_profile: {
      ...DEFAULT_SCHOOL_PROFILE,
      ...(db.school_profile || {}),
    },
    users,
    ruangan: db.ruangan,
    kategori: db.kategori,
    sumber_dana: db.sumber_dana,
    kepemilikan: db.kepemilikan,
    inventaris: db.inventaris,
    inventaris_unit: db.inventaris_unit,
    inventaris_foto: db.inventaris_foto,
    inventaris_verifikasi: db.inventaris_verifikasi,
    berita_acara: db.berita_acara,
    berita_acara_detail: db.berita_acara_detail,
    inventaris_riwayat: db.inventaris_riwayat,
    barcode_sequences: db.barcode_sequences,
    stats: {
      totalJenis: activeItems.length,
      totalUnit,
      totalBarcodeUnit: db.inventaris_unit.length,
      totalRuanganAktif: db.ruangan.filter((r) => r.aktif).length,
      totalNilaiPerolehan,
      totalBaik,
      totalRusakRingan,
      totalRusakBerat,
      totalHilang,
      belumVerifikasi,
      sudahVerifikasi,
      dataBelumLengkap,
    },
  };
}

export function generateUnitsForItem(
  db: SimsarDatabase,
  item: Inventaris,
  targetTotal: number
): InventarisUnit[] {
  const existing = db.inventaris_unit.filter((u) => u.inventaris_id === item.id);
  const needed = Math.max(0, targetTotal - existing.length);
  if (needed === 0) return [];

  const sd = db.sumber_dana.find((s) => s.id === item.sumber_dana_id);
  const sdKode = sd?.kode_sumber_dana || 'TDK';
  const ts = nowIso();
  const created: InventarisUnit[] = [];
  let maxUrut = existing.reduce((m, u) => Math.max(m, u.nomor_urut), 0);

  for (let i = 0; i < needed; i++) {
    maxUrut += 1;
    const unit: InventarisUnit = {
      id: nextId(db, 'inventaris_unit'),
      inventaris_id: item.id,
      kode_barcode: nextBarcode(db, sdKode, item.tahun_perolehan),
      nomor_urut: maxUrut,
      nomor_seri: existing.length === 0 && targetTotal === 1 ? item.nomor_seri : '',
      kondisi: item.kondisi,
      status_fisik: item.status_fisik,
      ruangan_id: item.ruangan_id,
      penanggung_jawab: item.penanggung_jawab,
      catatan: '',
      tanggal_verifikasi: null,
      verified_by: null,
      created_at: ts,
      updated_at: ts,
    };
    db.inventaris_unit.push(unit);
    created.push(unit);
  }
  return created;
}

export function adjustConditionCounts(
  item: Inventaris,
  newJumlah: number,
  baik: number,
  rusakRingan: number,
  rusakBerat: number
): { jumlah_baik: number; jumlah_rusak_ringan: number; jumlah_rusak_berat: number; kondisi: KondisiBarang } {
  const rb = Math.max(0, Math.min(newJumlah, Math.floor(rusakBerat)));
  const rr = Math.max(0, Math.min(newJumlah - rb, Math.floor(rusakRingan)));
  const b = Math.max(0, newJumlah - rb - rr);
  // Keep provided baik only if sum matches
  const finalBaik = b + rr + rb === newJumlah ? b : Math.max(0, Math.floor(baik));
  return {
    jumlah_baik: finalBaik,
    jumlah_rusak_ringan: rr,
    jumlah_rusak_berat: rb,
    kondisi: computeKondisi(rr, rb),
  };
}

/**
 * Loads realistic sample inventory data ONLY on explicit user trigger so
 * the school can test barcode printing, verification, and BAST before wiping
 * via "Reset Data Pengujian".
 */
export function loadSampleData(db: SimsarDatabase, actorId: number): number {
  const findKat = (kode: string) => db.kategori.find((k) => k.kode_kategori === kode)?.id || db.kategori[0]?.id || 1;
  const findRoom = (kode: string) => db.ruangan.find((r) => r.kode_ruangan === kode)?.id || db.ruangan[0]?.id || 1;
  const findDana = (kode: string) => db.sumber_dana.find((s) => s.kode_sumber_dana === kode)?.id || null;
  const findMilik = (nama: string) => db.kepemilikan.find((k) => k.nama_kepemilikan === nama)?.id || null;

  const ts = nowIso();
  const tahun = 2026;
  const samples = [
    {
      nama_barang: 'Laptop Praktik Siswa',
      kategori_id: findKat('KOMJAR'),
      merk: 'Acer',
      tipe_model: 'TravelMate P214-53',
      nomor_seri: '',
      jumlah: 4,
      jumlah_baik: 3,
      jumlah_rusak_ringan: 1,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom('R-TKJ-01'),
      penanggung_jawab: 'Kepala Lab TKJ',
      sumber_dana_id: findDana('BPOPP'),
      nilai_perolehan: 35200000,
      kepemilikan_id: findMilik('Milik Sekolah'),
      mode_pelacakan: 'unit' as const,
      keterangan: 'Data contoh uji coba — dapat dihapus lewat Reset Data Pengujian.',
    },
    {
      nama_barang: 'Access Point Ceiling',
      kategori_id: findKat('KOMJAR'),
      merk: 'Ruijie',
      tipe_model: 'RG-RAP2200',
      nomor_seri: '',
      jumlah: 6,
      jumlah_baik: 6,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom('R-TKJ-01'),
      penanggung_jawab: 'Kepala Lab TKJ',
      sumber_dana_id: findDana('BOS'),
      nilai_perolehan: 14400000,
      kepemilikan_id: findMilik('Milik Sekolah'),
      mode_pelacakan: 'unit' as const,
      keterangan: 'Data contoh uji coba jaringan sekolah.',
    },
    {
      nama_barang: 'Proyektor XGA 3400 Lumens',
      kategori_id: findKat('AV'),
      merk: 'Epson',
      tipe_model: 'EB-E600',
      nomor_seri: '',
      jumlah: 3,
      jumlah_baik: 3,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom('R-TU-01'),
      penanggung_jawab: 'Staff Sarpras',
      sumber_dana_id: findDana('DAK'),
      nilai_perolehan: 24864000,
      kepemilikan_id: findMilik('Milik Sekolah'),
      mode_pelacakan: 'unit' as const,
      keterangan: 'Data contoh uji coba perangkat presentasi.',
    },
    {
      nama_barang: 'Meja & Kursi Siswa Kayu',
      kategori_id: findKat('FURN'),
      merk: 'Lokal',
      tipe_model: 'Set Standar SMK',
      nomor_seri: '',
      jumlah: 36,
      jumlah_baik: 34,
      jumlah_rusak_ringan: 2,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom('R-PERPUS'),
      penanggung_jawab: 'Kepala Perpustakaan',
      sumber_dana_id: findDana('APBD'),
      nilai_perolehan: 19800000,
      kepemilikan_id: findMilik('Milik Sekolah'),
      mode_pelacakan: 'kolektif' as const,
      keterangan: 'Dicatat secara kolektif (tanpa barcode per unit).',
    },
    {
      nama_barang: 'Printer InkJet Multifungsi',
      kategori_id: findKat('KANTOR'),
      merk: 'Canon',
      tipe_model: 'G3020',
      nomor_seri: 'CN-2026-00912',
      jumlah: 2,
      jumlah_baik: 1,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 1,
      ruangan_id: findRoom('R-TU-01'),
      penanggung_jawab: 'Staff Tata Usaha',
      sumber_dana_id: findDana('BOS'),
      nilai_perolehan: 4900000,
      kepemilikan_id: findMilik('Milik Sekolah'),
      mode_pelacakan: 'unit' as const,
      keterangan: '1 unit butuh perbaikan head printer.',
    },
    {
      nama_barang: 'Tandu Lipat Medis',
      kategori_id: findKat('LAIN'),
      merk: 'GEA',
      tipe_model: 'YDC-1A9',
      nomor_seri: '',
      jumlah: 2,
      jumlah_baik: 2,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom('R-UKS-01'),
      penanggung_jawab: 'Pembina UKS',
      sumber_dana_id: findDana('BPOPP'),
      nilai_perolehan: 2730000,
      kepemilikan_id: findMilik('Milik Sekolah'),
      mode_pelacakan: 'unit' as const,
      keterangan: 'Data contoh uji coba fasilitas UKS.',
    },
  ];

  let createdCount = 0;
  for (const s of samples) {
    const kondisi = computeKondisi(s.jumlah_rusak_ringan, s.jumlah_rusak_berat);
    const inv: Inventaris = {
      id: nextId(db, 'inventaris'),
      kode_inventaris: nextKodeInventaris(db, tahun),
      nama_barang: s.nama_barang,
      kategori_id: s.kategori_id,
      merk: s.merk,
      tipe_model: s.tipe_model,
      nomor_seri: s.nomor_seri,
      jumlah: s.jumlah,
      jumlah_baik: s.jumlah_baik,
      jumlah_rusak_ringan: s.jumlah_rusak_ringan,
      jumlah_rusak_berat: s.jumlah_rusak_berat,
      ruangan_id: s.ruangan_id,
      penanggung_jawab: s.penanggung_jawab,
      tahun_perolehan: tahun,
      tanggal_perolehan: todayDate(),
      sumber_dana_id: s.sumber_dana_id,
      nilai_perolehan: s.nilai_perolehan,
      kepemilikan_id: s.kepemilikan_id,
      kondisi,
      status_fisik: 'Ada',
      status_inventaris: 'Aktif',
      mode_pelacakan: s.mode_pelacakan,
      tanggal_verifikasi: null,
      verified_by: null,
      keterangan: s.keterangan,
      created_by: actorId,
      created_at: ts,
      updated_at: ts,
    };
    db.inventaris.push(inv);
    if (inv.mode_pelacakan === 'unit') {
      generateUnitsForItem(db, inv, inv.jumlah);
    }
    db.inventaris_riwayat.push({
      id: nextId(db, 'inventaris_riwayat'),
      inventaris_id: inv.id,
      berita_acara_id: null,
      jenis_transaksi: 'Pencatatan Awal',
      pj_lama: '-',
      pj_baru: inv.penanggung_jawab || '-',
      ruangan_lama_id: null,
      ruangan_baru_id: inv.ruangan_id,
      jumlah: inv.jumlah,
      kondisi: inv.kondisi,
      tanggal: todayDate(),
      keterangan: 'Dimuat melalui data uji coba SIMSAR',
      created_by: actorId,
      created_at: ts,
    });
    createdCount += 1;
  }

  return createdCount;
}

/**
 * Deletes uploaded files safely inside UPLOAD_DIR when resetting transactional data.
 */
export function clearUploadFiles(): void {
  ensureDirs();
  const entries = fs.readdirSync(UPLOAD_DIR);
  for (const name of entries) {
    const full = path.resolve(UPLOAD_DIR, name);
    if (full.startsWith(UPLOAD_DIR + path.sep)) {
      fs.rmSync(full, { force: true });
    }
  }
}

export function resetTransactionalData(db: SimsarDatabase): {
  deletedInventaris: number;
  deletedUnits: number;
  deletedBast: number;
  deletedRiwayat: number;
} {
  const result = {
    deletedInventaris: db.inventaris.length,
    deletedUnits: db.inventaris_unit.length,
    deletedBast: db.berita_acara.length,
    deletedRiwayat: db.inventaris_riwayat.length,
  };
  // Preserves users, master data, and barcode_sequences (numbers are NEVER reused!)
  db.inventaris_riwayat = [];
  db.berita_acara_detail = [];
  db.berita_acara = [];
  db.inventaris_verifikasi = [];
  db.inventaris_foto = [];
  db.inventaris_unit = [];
  db.inventaris = [];
  db.meta.inventaris_seq_year = {};
  clearUploadFiles();
  return result;
}
