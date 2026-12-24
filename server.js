// server.ts
import "dotenv/config";
import crypto2 from "crypto";
import fs3 from "fs";
import path3 from "path";
import express from "express";
import { z as z3 } from "zod";

// server/auth.ts
import crypto from "crypto";
var EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");
function getSessionSecret() {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, originalHex] = storedHash.split(":");
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, "hex");
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}
var TOKEN_TTL_MS = 12 * 60 * 60 * 1e3;
function signSessionToken(user) {
  const now = Date.now();
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    iat: now,
    exp: now + TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  try {
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    const decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (typeof decoded.sub !== "number" || typeof decoded.exp !== "number" || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
function getEnvAdminPassword() {
  const pw = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  return pw && pw.length >= 8 ? pw : null;
}

// server/db.ts
import fs from "fs";
import os from "os";
import path from "path";

// src/types/simsar.ts
function computeKondisi(jumlahRusakRingan, jumlahRusakBerat) {
  if (jumlahRusakBerat > 0) return "Rusak Berat";
  if (jumlahRusakRingan > 0) return "Rusak Ringan";
  return "Baik";
}
function getInventarisQualityIssues(item, units) {
  const issues = [];
  if (!item.merk.trim()) issues.push({ field: "merk", label: "Merk kosong" });
  if (!item.tipe_model.trim()) issues.push({ field: "tipe_model", label: "Tipe/model kosong" });
  if (item.mode_pelacakan === "unit") {
    const itemUnits = units.filter((u) => u.inventaris_id === item.id);
    if (itemUnits.length < item.jumlah) {
      issues.push({
        field: "unit_barcode",
        label: `Barcode belum lengkap (${itemUnits.length}/${item.jumlah})`
      });
    }
    const missingSn = itemUnits.filter((u) => !u.nomor_seri.trim()).length;
    if (missingSn > 0 && !item.nomor_seri.trim()) {
      issues.push({ field: "nomor_seri", label: `${missingSn} unit tanpa no. seri` });
    }
  } else if (!item.nomor_seri.trim() && item.nilai_perolehan >= 1e6) {
    issues.push({ field: "nomor_seri", label: "No. seri kosong" });
  }
  if (!item.kepemilikan_id) issues.push({ field: "kepemilikan_id", label: "Kepemilikan belum dipilih" });
  if (!item.sumber_dana_id) issues.push({ field: "sumber_dana_id", label: "Sumber dana belum dipilih" });
  if (!item.penanggung_jawab.trim()) issues.push({ field: "penanggung_jawab", label: "PJ kosong" });
  if (!item.tanggal_verifikasi) issues.push({ field: "verifikasi", label: "Belum diverifikasi" });
  return issues;
}

// server/db.ts
function tryEnsureWritableDir(dir) {
  try {
    const resolved = path.resolve(dir);
    if (!fs.existsSync(resolved)) {
      fs.mkdirSync(resolved, { recursive: true });
    }
    const uploads = path.resolve(resolved, "uploads");
    if (!fs.existsSync(uploads)) {
      fs.mkdirSync(uploads, { recursive: true });
    }
    const probe = path.resolve(resolved, `.write-probe-${process.pid}`);
    fs.writeFileSync(probe, "");
    fs.rmSync(probe, { force: true });
    return true;
  } catch (err) {
    const code = err?.code;
    if (code === "EACCES" || code === "EPERM" || code === "EROFS") {
      return false;
    }
    throw err;
  }
}
function resolveDataDir() {
  const candidates = [
    process.env.SIMSAR_DATA_DIR?.trim(),
    path.resolve(process.cwd(), "data"),
    path.resolve(os.tmpdir(), "simsar-data")
  ].filter((c) => Boolean(c));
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
  throw new Error("Tidak dapat menemukan direktori penyimpanan yang dapat ditulis untuk SIMSAR.");
}
var DATA_DIR = resolveDataDir();
var UPLOAD_DIR = path.resolve(DATA_DIR, "uploads");
var DB_FILE = path.resolve(DATA_DIR, "simsar-store.json");
function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function todayDate() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function createInitialDb() {
  const ts = nowIso();
  const kategoriSeed = [
    ["AV", "Audio Visual", "Proyektor, sound system, kamera, layar"],
    ["BERSIH", "Peralatan Kebersihan", "Alat kebersihan lingkungan sekolah"],
    ["BUKU", "Buku/Perpustakaan", "Koleksi buku teks dan referensi"],
    ["ELEK", "Elektronik", "Perangkat elektronik umum & pendingin ruangan"],
    ["FURN", "Furniture", "Meja, kursi, lemari, rak arsip"],
    ["KANTOR", "Peralatan Kantor", "Mesin ketik, printer, scanner, alat administrasi"],
    ["KEND", "Kendaraan", "Kendaraan operasional sekolah"],
    ["KOMJAR", "Komputer & Jaringan", "PC, laptop, server, router, access point, switch"],
    ["LAB", "Alat Laboratorium", "Peralatan lab sains dan pengukuran"],
    ["LAIN", "Lainnya", "Barang inventaris di luar kategori utama"],
    ["MESIN", "Mesin", "Mesin praktik bengkel dan produksi"],
    ["OR", "Alat Olahraga", "Peralatan pendidikan jasmani dan olahraga"],
    ["PRAKTIK", "Peralatan Praktik", "Perangkat kejuruan dan bengkel siswa"]
  ];
  const sumberDanaSeed = [
    ["BOS", "BOSP", "Bantuan Operasional Satuan Pendidikan"],
    ["BPOPP", "BPOPP", "Biaya Penunjang Operasional Penyelenggaraan Pendidikan"],
    ["APBD", "APBD", "Anggaran Pendapatan dan Belanja Daerah"],
    ["APBN", "APBN", "Anggaran Pendapatan dan Belanja Negara"],
    ["DAK", "DAK", "Dana Alokasi Khusus Fisik Pendidikan"],
    ["KMT", "Komite", "Sumbangan/dukungan Komite Sekolah"],
    ["HBH", "Hibah", "Hibah dari pihak ketiga/DUDI"],
    ["BP", "Bantuan Pemerintah", "Program bantuan pemerintah pusat/provinsi"],
    ["DNS", "Donasi", "Donasi alumni/masyarakat"],
    ["LAIN", "Lainnya", "Sumber dana sah lainnya"],
    ["TDK", "Tidak Diketahui", "Sumber dana awal belum terdokumentasi"]
  ];
  const kepemilikanSeed = [
    ["Milik Sekolah", "Aset milik resmi SMK Negeri 1 Geger"],
    ["Hibah", "Aset diterima melalui naskah hibah"],
    ["Pinjaman", "Aset pinjam pakai instansi lain"],
    ["Titipan", "Aset titipan sementara"],
    ["Lainnya", "Status kepemilikan lain"],
    ["Tidak Diketahui", "Status kepemilikan belum terverifikasi"]
  ];
  const ruanganSeed = [
    ["R-TKJ-01", "Lab TKJ 1", "Gedung Utama", "TKJ", ""],
    ["R-TU-01", "Ruang Tata Usaha", "Gedung Utama", "Administrasi", ""],
    ["R-UKS-01", "Ruang UKS", "Gedung B", "Kesiswaan", ""],
    ["R-PERPUS", "Perpustakaan", "Gedung Utama", "Perpustakaan", ""],
    ["R-GUDANG", "Gudang Sarpras", "Gedung C", "Sarpras", ""]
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
        inventaris_riwayat: 1
      },
      inventaris_seq_year: {}
    },
    users: [],
    ruangan: ruanganSeed.map(([kode, nama, gedung, unit, pj], idx) => ({
      id: idx + 1,
      kode_ruangan: kode,
      nama_ruangan: nama,
      gedung,
      unit,
      penanggung_jawab: pj,
      keterangan: "",
      aktif: true,
      created_at: ts,
      updated_at: ts
    })),
    kategori: kategoriSeed.map(([kode, nama, ket], idx) => ({
      id: idx + 1,
      kode_kategori: kode,
      nama_kategori: nama,
      keterangan: ket,
      aktif: true,
      created_at: ts,
      updated_at: ts
    })),
    sumber_dana: sumberDanaSeed.map(([kode, nama, ket], idx) => ({
      id: idx + 1,
      kode_sumber_dana: kode,
      nama_sumber_dana: nama,
      keterangan: ket,
      aktif: true,
      created_at: ts,
      updated_at: ts
    })),
    kepemilikan: kepemilikanSeed.map(([nama, ket], idx) => ({
      id: idx + 1,
      nama_kepemilikan: nama,
      keterangan: ket,
      aktif: true,
      created_at: ts,
      updated_at: ts
    })),
    inventaris: [],
    inventaris_unit: [],
    inventaris_foto: [],
    inventaris_verifikasi: [],
    berita_acara: [],
    berita_acara_detail: [],
    inventaris_riwayat: [],
    barcode_sequences: []
  };
}
var cachedDb = null;
function getDb() {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    persistDb(initial);
    cachedDb = initial;
    return cachedDb;
  }
  const raw = fs.readFileSync(DB_FILE, "utf8");
  cachedDb = JSON.parse(raw);
  return cachedDb;
}
function persistDb(db) {
  ensureDirs();
  const tmpFile = `${DB_FILE}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
}
function nextId(db, table) {
  const current = db.meta.nextIds[table] || 1;
  db.meta.nextIds[table] = current + 1;
  return current;
}
function nextKodeInventaris(db, tahun) {
  const key = String(tahun);
  const next = (db.meta.inventaris_seq_year[key] || 0) + 1;
  db.meta.inventaris_seq_year[key] = next;
  return `INV-${tahun}-${String(next).padStart(6, "0")}`;
}
function nextBarcode(db, sumberDanaKode, tahun) {
  const cleanKode = (sumberDanaKode || "TDK").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "TDK";
  const key = `${cleanKode}-${tahun}`;
  let seq = db.barcode_sequences.find((s) => s.key === key);
  if (!seq) {
    seq = {
      key,
      kode_sumber_dana: cleanKode,
      tahun,
      last_number: 0
    };
    db.barcode_sequences.push(seq);
  }
  seq.last_number += 1;
  return `${cleanKode}-${tahun}-INV-${String(seq.last_number).padStart(5, "0")}`;
}
function sanitizeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    created_at: u.created_at,
    updated_at: u.updated_at
  };
}
function buildSnapshot(db, requesterRole) {
  const activeItems = db.inventaris.filter((i) => i.status_inventaris === "Aktif");
  const totalUnit = activeItems.reduce((acc, i) => acc + i.jumlah, 0);
  const totalNilaiPerolehan = activeItems.reduce((acc, i) => acc + i.nilai_perolehan, 0);
  const totalBaik = activeItems.reduce((acc, i) => acc + i.jumlah_baik, 0);
  const totalRusakRingan = activeItems.reduce((acc, i) => acc + i.jumlah_rusak_ringan, 0);
  const totalRusakBerat = activeItems.reduce((acc, i) => acc + i.jumlah_rusak_berat, 0);
  const totalHilang = activeItems.filter((i) => i.status_fisik === "Hilang").reduce((acc, i) => acc + i.jumlah, 0);
  const sudahVerifikasi = activeItems.filter((i) => Boolean(i.tanggal_verifikasi)).length;
  const belumVerifikasi = activeItems.length - sudahVerifikasi;
  const dataBelumLengkap = activeItems.filter(
    (i) => getInventarisQualityIssues(i, db.inventaris_unit).length > 0
  ).length;
  const users = requesterRole === "admin" ? db.users.map(sanitizeUser) : db.users.map((u) => ({
    ...sanitizeUser(u),
    email: ""
  }));
  return {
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
      dataBelumLengkap
    }
  };
}
function generateUnitsForItem(db, item, targetTotal) {
  const existing = db.inventaris_unit.filter((u) => u.inventaris_id === item.id);
  const needed = Math.max(0, targetTotal - existing.length);
  if (needed === 0) return [];
  const sd = db.sumber_dana.find((s) => s.id === item.sumber_dana_id);
  const sdKode = sd?.kode_sumber_dana || "TDK";
  const ts = nowIso();
  const created = [];
  let maxUrut = existing.reduce((m, u) => Math.max(m, u.nomor_urut), 0);
  for (let i = 0; i < needed; i++) {
    maxUrut += 1;
    const unit = {
      id: nextId(db, "inventaris_unit"),
      inventaris_id: item.id,
      kode_barcode: nextBarcode(db, sdKode, item.tahun_perolehan),
      nomor_urut: maxUrut,
      nomor_seri: existing.length === 0 && targetTotal === 1 ? item.nomor_seri : "",
      kondisi: item.kondisi,
      status_fisik: item.status_fisik,
      ruangan_id: item.ruangan_id,
      penanggung_jawab: item.penanggung_jawab,
      catatan: "",
      tanggal_verifikasi: null,
      verified_by: null,
      created_at: ts,
      updated_at: ts
    };
    db.inventaris_unit.push(unit);
    created.push(unit);
  }
  return created;
}
function adjustConditionCounts(item, newJumlah, baik, rusakRingan, rusakBerat) {
  const rb = Math.max(0, Math.min(newJumlah, Math.floor(rusakBerat)));
  const rr = Math.max(0, Math.min(newJumlah - rb, Math.floor(rusakRingan)));
  const b = Math.max(0, newJumlah - rb - rr);
  const finalBaik = b + rr + rb === newJumlah ? b : Math.max(0, Math.floor(baik));
  return {
    jumlah_baik: finalBaik,
    jumlah_rusak_ringan: rr,
    jumlah_rusak_berat: rb,
    kondisi: computeKondisi(rr, rb)
  };
}
function loadSampleData(db, actorId) {
  const findKat = (kode) => db.kategori.find((k) => k.kode_kategori === kode)?.id || db.kategori[0]?.id || 1;
  const findRoom = (kode) => db.ruangan.find((r) => r.kode_ruangan === kode)?.id || db.ruangan[0]?.id || 1;
  const findDana = (kode) => db.sumber_dana.find((s) => s.kode_sumber_dana === kode)?.id || null;
  const findMilik = (nama) => db.kepemilikan.find((k) => k.nama_kepemilikan === nama)?.id || null;
  const ts = nowIso();
  const tahun = 2026;
  const samples = [
    {
      nama_barang: "Laptop Praktik Siswa",
      kategori_id: findKat("KOMJAR"),
      merk: "Acer",
      tipe_model: "TravelMate P214-53",
      nomor_seri: "",
      jumlah: 4,
      jumlah_baik: 3,
      jumlah_rusak_ringan: 1,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom("R-TKJ-01"),
      penanggung_jawab: "Kepala Lab TKJ",
      sumber_dana_id: findDana("BPOPP"),
      nilai_perolehan: 352e5,
      kepemilikan_id: findMilik("Milik Sekolah"),
      mode_pelacakan: "unit",
      keterangan: "Data contoh uji coba \u2014 dapat dihapus lewat Reset Data Pengujian."
    },
    {
      nama_barang: "Access Point Ceiling",
      kategori_id: findKat("KOMJAR"),
      merk: "Ruijie",
      tipe_model: "RG-RAP2200",
      nomor_seri: "",
      jumlah: 6,
      jumlah_baik: 6,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom("R-TKJ-01"),
      penanggung_jawab: "Kepala Lab TKJ",
      sumber_dana_id: findDana("BOS"),
      nilai_perolehan: 144e5,
      kepemilikan_id: findMilik("Milik Sekolah"),
      mode_pelacakan: "unit",
      keterangan: "Data contoh uji coba jaringan sekolah."
    },
    {
      nama_barang: "Proyektor XGA 3400 Lumens",
      kategori_id: findKat("AV"),
      merk: "Epson",
      tipe_model: "EB-E600",
      nomor_seri: "",
      jumlah: 3,
      jumlah_baik: 3,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom("R-TU-01"),
      penanggung_jawab: "Staff Sarpras",
      sumber_dana_id: findDana("DAK"),
      nilai_perolehan: 24864e3,
      kepemilikan_id: findMilik("Milik Sekolah"),
      mode_pelacakan: "unit",
      keterangan: "Data contoh uji coba perangkat presentasi."
    },
    {
      nama_barang: "Meja & Kursi Siswa Kayu",
      kategori_id: findKat("FURN"),
      merk: "Lokal",
      tipe_model: "Set Standar SMK",
      nomor_seri: "",
      jumlah: 36,
      jumlah_baik: 34,
      jumlah_rusak_ringan: 2,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom("R-PERPUS"),
      penanggung_jawab: "Kepala Perpustakaan",
      sumber_dana_id: findDana("APBD"),
      nilai_perolehan: 198e5,
      kepemilikan_id: findMilik("Milik Sekolah"),
      mode_pelacakan: "kolektif",
      keterangan: "Dicatat secara kolektif (tanpa barcode per unit)."
    },
    {
      nama_barang: "Printer InkJet Multifungsi",
      kategori_id: findKat("KANTOR"),
      merk: "Canon",
      tipe_model: "G3020",
      nomor_seri: "CN-2026-00912",
      jumlah: 2,
      jumlah_baik: 1,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 1,
      ruangan_id: findRoom("R-TU-01"),
      penanggung_jawab: "Staff Tata Usaha",
      sumber_dana_id: findDana("BOS"),
      nilai_perolehan: 49e5,
      kepemilikan_id: findMilik("Milik Sekolah"),
      mode_pelacakan: "unit",
      keterangan: "1 unit butuh perbaikan head printer."
    },
    {
      nama_barang: "Tandu Lipat Medis",
      kategori_id: findKat("LAIN"),
      merk: "GEA",
      tipe_model: "YDC-1A9",
      nomor_seri: "",
      jumlah: 2,
      jumlah_baik: 2,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan_id: findRoom("R-UKS-01"),
      penanggung_jawab: "Pembina UKS",
      sumber_dana_id: findDana("BPOPP"),
      nilai_perolehan: 273e4,
      kepemilikan_id: findMilik("Milik Sekolah"),
      mode_pelacakan: "unit",
      keterangan: "Data contoh uji coba fasilitas UKS."
    }
  ];
  let createdCount = 0;
  for (const s of samples) {
    const kondisi = computeKondisi(s.jumlah_rusak_ringan, s.jumlah_rusak_berat);
    const inv = {
      id: nextId(db, "inventaris"),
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
      status_fisik: "Ada",
      status_inventaris: "Aktif",
      mode_pelacakan: s.mode_pelacakan,
      tanggal_verifikasi: null,
      verified_by: null,
      keterangan: s.keterangan,
      created_by: actorId,
      created_at: ts,
      updated_at: ts
    };
    db.inventaris.push(inv);
    if (inv.mode_pelacakan === "unit") {
      generateUnitsForItem(db, inv, inv.jumlah);
    }
    db.inventaris_riwayat.push({
      id: nextId(db, "inventaris_riwayat"),
      inventaris_id: inv.id,
      berita_acara_id: null,
      jenis_transaksi: "Pencatatan Awal",
      pj_lama: "-",
      pj_baru: inv.penanggung_jawab || "-",
      ruangan_lama_id: null,
      ruangan_baru_id: inv.ruangan_id,
      jumlah: inv.jumlah,
      kondisi: inv.kondisi,
      tanggal: todayDate(),
      keterangan: "Dimuat melalui data uji coba SIMSAR",
      created_by: actorId,
      created_at: ts
    });
    createdCount += 1;
  }
  return createdCount;
}
function clearUploadFiles() {
  ensureDirs();
  const entries = fs.readdirSync(UPLOAD_DIR);
  for (const name of entries) {
    const full = path.resolve(UPLOAD_DIR, name);
    if (full.startsWith(UPLOAD_DIR + path.sep)) {
      fs.rmSync(full, { force: true });
    }
  }
}
function resetTransactionalData(db) {
  const result = {
    deletedInventaris: db.inventaris.length,
    deletedUnits: db.inventaris_unit.length,
    deletedBast: db.berita_acara.length,
    deletedRiwayat: db.inventaris_riwayat.length
  };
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

// server/schema-sql.ts
var MARIADB_SCHEMA_SQL = `-- ============================================================================
-- SIMSAR - Sistem Inventaris Sarana dan Prasarana
-- SMK Negeri 1 Geger
-- Skema Database MariaDB 10.11+ (13 Tabel Inti + Pelacakan Barcode Code 128)
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Tabel pengguna & hak akses
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  email_verified_at TIMESTAMP NULL DEFAULT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('admin', 'operator', 'pimpinan') NOT NULL DEFAULT 'operator',
  active TINYINT(1) NOT NULL DEFAULT 1,
  remember_token VARCHAR(100) NULL DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Master ruangan
CREATE TABLE IF NOT EXISTS ruangan (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode_ruangan VARCHAR(40) NOT NULL UNIQUE,
  nama_ruangan VARCHAR(150) NOT NULL,
  gedung VARCHAR(100) NOT NULL DEFAULT '',
  unit VARCHAR(100) NOT NULL DEFAULT '',
  penanggung_jawab VARCHAR(150) NOT NULL DEFAULT '',
  keterangan TEXT NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Master kategori
CREATE TABLE IF NOT EXISTS kategori (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode_kategori VARCHAR(40) NOT NULL UNIQUE,
  nama_kategori VARCHAR(150) NOT NULL,
  keterangan TEXT NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Master sumber dana (termasuk kode pendek untuk format barcode Code 128)
CREATE TABLE IF NOT EXISTS sumber_dana (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode_sumber_dana VARCHAR(20) NOT NULL UNIQUE,
  nama_sumber_dana VARCHAR(150) NOT NULL UNIQUE,
  keterangan TEXT NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Master kepemilikan
CREATE TABLE IF NOT EXISTS kepemilikan (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama_kepemilikan VARCHAR(150) NOT NULL UNIQUE,
  keterangan TEXT NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Urutan nomor barcode monotonik (tidak pernah direset/dipakai ulang)
CREATE TABLE IF NOT EXISTS barcode_sequences (
  sequence_key VARCHAR(40) PRIMARY KEY,
  kode_sumber_dana VARCHAR(20) NOT NULL,
  tahun SMALLINT UNSIGNED NOT NULL,
  last_number INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Data induk inventaris barang
CREATE TABLE IF NOT EXISTS inventaris (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode_inventaris VARCHAR(60) NOT NULL UNIQUE,
  nama_barang VARCHAR(255) NOT NULL,
  kategori_id BIGINT UNSIGNED NOT NULL,
  merk VARCHAR(120) NOT NULL DEFAULT '',
  tipe_model VARCHAR(255) NOT NULL DEFAULT '',
  nomor_seri VARCHAR(150) NOT NULL DEFAULT '',
  jumlah INT UNSIGNED NOT NULL DEFAULT 1,
  jumlah_baik INT UNSIGNED NOT NULL DEFAULT 1,
  jumlah_rusak_ringan INT UNSIGNED NOT NULL DEFAULT 0,
  jumlah_rusak_berat INT UNSIGNED NOT NULL DEFAULT 0,
  ruangan_id BIGINT UNSIGNED NOT NULL,
  penanggung_jawab VARCHAR(150) NOT NULL DEFAULT '',
  tahun_perolehan SMALLINT UNSIGNED NOT NULL,
  tanggal_perolehan DATE NULL,
  sumber_dana_id BIGINT UNSIGNED NULL,
  nilai_perolehan DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  kepemilikan_id BIGINT UNSIGNED NULL,
  kondisi ENUM('Baik', 'Rusak Ringan', 'Rusak Berat') NOT NULL DEFAULT 'Baik',
  status_fisik ENUM('Ada', 'Hilang') NOT NULL DEFAULT 'Ada',
  status_inventaris ENUM('Aktif', 'Tidak Aktif', 'Dihapuskan') NOT NULL DEFAULT 'Aktif',
  mode_pelacakan ENUM('unit', 'kolektif') NOT NULL DEFAULT 'unit',
  tanggal_verifikasi DATE NULL,
  verified_by BIGINT UNSIGNED NULL,
  keterangan TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_inventaris_ruangan (ruangan_id),
  INDEX idx_inventaris_kategori (kategori_id),
  INDEX idx_inventaris_tahun (tahun_perolehan),
  CONSTRAINT fk_inv_kategori FOREIGN KEY (kategori_id) REFERENCES kategori(id) ON DELETE RESTRICT,
  CONSTRAINT fk_inv_ruangan FOREIGN KEY (ruangan_id) REFERENCES ruangan(id) ON DELETE RESTRICT,
  CONSTRAINT fk_inv_sumber_dana FOREIGN KEY (sumber_dana_id) REFERENCES sumber_dana(id) ON DELETE SET NULL,
  CONSTRAINT fk_inv_kepemilikan FOREIGN KEY (kepemilikan_id) REFERENCES kepemilikan(id) ON DELETE SET NULL,
  CONSTRAINT fk_inv_verified_by FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_inv_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Identitas unit fisik & barcode Code 128 ([Sumber Dana]-[Tahun]-INV-[Nomor Unik])
CREATE TABLE IF NOT EXISTS inventaris_unit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventaris_id BIGINT UNSIGNED NOT NULL,
  kode_barcode VARCHAR(60) NOT NULL UNIQUE,
  nomor_urut INT UNSIGNED NOT NULL,
  nomor_seri VARCHAR(150) NOT NULL DEFAULT '',
  kondisi ENUM('Baik', 'Rusak Ringan', 'Rusak Berat') NOT NULL DEFAULT 'Baik',
  status_fisik ENUM('Ada', 'Hilang') NOT NULL DEFAULT 'Ada',
  ruangan_id BIGINT UNSIGNED NOT NULL,
  penanggung_jawab VARCHAR(150) NOT NULL DEFAULT '',
  catatan TEXT NULL,
  tanggal_verifikasi DATE NULL,
  verified_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_unit_inventaris (inventaris_id),
  INDEX idx_unit_ruangan (ruangan_id),
  CONSTRAINT fk_unit_inventaris FOREIGN KEY (inventaris_id) REFERENCES inventaris(id) ON DELETE CASCADE,
  CONSTRAINT fk_unit_ruangan FOREIGN KEY (ruangan_id) REFERENCES ruangan(id) ON DELETE RESTRICT,
  CONSTRAINT fk_unit_verified_by FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Foto barang (utama, nomor seri, kerusakan)
CREATE TABLE IF NOT EXISTS inventaris_foto (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventaris_id BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  jenis ENUM('utama', 'serial', 'kerusakan') NOT NULL DEFAULT 'utama',
  keterangan VARCHAR(255) NULL,
  uploaded_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_foto_inventaris FOREIGN KEY (inventaris_id) REFERENCES inventaris(id) ON DELETE CASCADE,
  CONSTRAINT fk_foto_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Riwayat verifikasi fisik
CREATE TABLE IF NOT EXISTS inventaris_verifikasi (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventaris_id BIGINT UNSIGNED NOT NULL,
  unit_id BIGINT UNSIGNED NULL,
  tanggal DATE NOT NULL,
  kondisi ENUM('Baik', 'Rusak Ringan', 'Rusak Berat') NOT NULL,
  status_fisik ENUM('Ada', 'Hilang') NOT NULL,
  ruangan_id BIGINT UNSIGNED NOT NULL,
  catatan TEXT NULL,
  verified_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_verifikasi_inv_tgl (inventaris_id, tanggal),
  CONSTRAINT fk_verif_inventaris FOREIGN KEY (inventaris_id) REFERENCES inventaris(id) ON DELETE CASCADE,
  CONSTRAINT fk_verif_unit FOREIGN KEY (unit_id) REFERENCES inventaris_unit(id) ON DELETE SET NULL,
  CONSTRAINT fk_verif_ruangan FOREIGN KEY (ruangan_id) REFERENCES ruangan(id) ON DELETE RESTRICT,
  CONSTRAINT fk_verif_user FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Header Berita Acara Serah Terima (BAST)
CREATE TABLE IF NOT EXISTS berita_acara_serah_terima (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nomor_ba VARCHAR(80) NOT NULL UNIQUE,
  tanggal DATE NOT NULL,
  jenis_serah_terima ENUM('Inventaris Baru', 'Alih Penanggung Jawab', 'Pengembalian', 'Perpindahan Lokasi') NOT NULL,
  pihak_pertama_nama VARCHAR(150) NOT NULL,
  pihak_pertama_jabatan VARCHAR(150) NOT NULL,
  pihak_kedua_nama VARCHAR(150) NOT NULL,
  pihak_kedua_jabatan VARCHAR(150) NOT NULL,
  ruangan_asal_id BIGINT UNSIGNED NULL,
  ruangan_tujuan_id BIGINT UNSIGNED NULL,
  status ENUM('Draft', 'Disahkan') NOT NULL DEFAULT 'Draft',
  keterangan TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ba_ruangan_asal FOREIGN KEY (ruangan_asal_id) REFERENCES ruangan(id) ON DELETE SET NULL,
  CONSTRAINT fk_ba_ruangan_tujuan FOREIGN KEY (ruangan_tujuan_id) REFERENCES ruangan(id) ON DELETE SET NULL,
  CONSTRAINT fk_ba_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Rincian barang pada Berita Acara Serah Terima
CREATE TABLE IF NOT EXISTS berita_acara_serah_terima_detail (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  berita_acara_id BIGINT UNSIGNED NOT NULL,
  inventaris_id BIGINT UNSIGNED NOT NULL,
  jumlah INT UNSIGNED NOT NULL DEFAULT 1,
  kondisi ENUM('Baik', 'Rusak Ringan', 'Rusak Berat') NOT NULL,
  keterangan VARCHAR(255) NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bad_ba FOREIGN KEY (berita_acara_id) REFERENCES berita_acara_serah_terima(id) ON DELETE CASCADE,
  CONSTRAINT fk_bad_inv FOREIGN KEY (inventaris_id) REFERENCES inventaris(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Rekam jejak perpindahan, serah terima, dan perubahan penanggung jawab
CREATE TABLE IF NOT EXISTS inventaris_riwayat (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventaris_id BIGINT UNSIGNED NOT NULL,
  berita_acara_id BIGINT UNSIGNED NULL,
  jenis_transaksi VARCHAR(100) NOT NULL,
  pj_lama VARCHAR(150) NOT NULL DEFAULT '',
  pj_baru VARCHAR(150) NOT NULL DEFAULT '',
  ruangan_lama_id BIGINT UNSIGNED NULL,
  ruangan_baru_id BIGINT UNSIGNED NULL,
  jumlah INT UNSIGNED NOT NULL DEFAULT 0,
  kondisi ENUM('Baik', 'Rusak Ringan', 'Rusak Berat') NOT NULL DEFAULT 'Baik',
  tanggal DATE NOT NULL,
  keterangan TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_riwayat_inv (inventaris_id, tanggal),
  CONSTRAINT fk_riw_inventaris FOREIGN KEY (inventaris_id) REFERENCES inventaris(id) ON DELETE CASCADE,
  CONSTRAINT fk_riw_ba FOREIGN KEY (berita_acara_id) REFERENCES berita_acara_serah_terima(id) ON DELETE SET NULL,
  CONSTRAINT fk_riw_ruangan_lama FOREIGN KEY (ruangan_lama_id) REFERENCES ruangan(id) ON DELETE SET NULL,
  CONSTRAINT fk_riw_ruangan_baru FOREIGN KEY (ruangan_baru_id) REFERENCES ruangan(id) ON DELETE SET NULL,
  CONSTRAINT fk_riw_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
`;

// server/gemini.ts
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
var scannedItemSchema = z.object({
  nama_barang: z.string().default(""),
  kategori_kode: z.string().default("LAIN"),
  merk: z.string().default(""),
  tipe_model: z.string().default(""),
  nomor_seri: z.string().default(""),
  jumlah: z.number().int().min(1).max(1e4).default(1),
  harga_total: z.number().min(0).default(0),
  catatan: z.string().default("")
});
var scanNotaResultSchema = z.object({
  toko: z.string().default(""),
  tanggal_pembelian: z.string().default(""),
  nomor_nota: z.string().default(""),
  catatan_umum: z.string().default(""),
  items: z.array(scannedItemSchema).default([])
});
function getClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum tersedia di server. Periksa panel Settings > Secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
async function analyzeReceiptImage(mimeType, base64Data, kategoriList) {
  const ai = getClient();
  const kategoriGuide = kategoriList.filter((k) => k.aktif).map((k) => `${k.kode_kategori}: ${k.nama_kategori}`).join("\n");
  const systemInstruction = `Anda adalah asisten ekstraksi data nota/faktur pengadaan sarana dan prasarana sekolah Indonesia (SMK Negeri 1 Geger).
Tugas: baca foto nota, kuitansi, faktur, atau invoice (ketik maupun tulisan tangan) dan ekstrak seluruh barang inventaris secara akurat.

Aturan ketat:
- Jangan mengarang nilai yang tidak terbaca; isi string kosong "" jika tidak tertera.
- Pisahkan setiap baris barang yang berbeda ke dalam array "items".
- "harga_total" adalah total harga per baris barang dalam angka Rupiah bulat (tanpa "Rp", titik, atau koma). Jika hanya tertera harga satuan dan jumlah, kalikan menjadi total baris.
- "tanggal_pembelian" dalam format YYYY-MM-DD (kosongkan "" jika tidak terbaca).
- Pilih "kategori_kode" paling sesuai dari daftar berikut:
${kategoriGuide}
- Gunakan bahasa Indonesia yang rapi.`;
  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: systemInstruction,
    generation_config: { thinking_level: "low" },
    store: false,
    input: [
      {
        type: "image",
        mime_type: mimeType,
        data: base64Data
      },
      {
        type: "text",
        text: "Ekstrak informasi toko, tanggal, nomor nota, dan seluruh daftar barang beserta jumlah, harga total baris, merk, tipe/model, nomor seri (bila ada), dan kategori kode terbaik dari foto nota ini."
      }
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          toko: { type: "string", description: "Nama toko/vendor penerbit nota." },
          tanggal_pembelian: { type: "string", description: "Format YYYY-MM-DD atau string kosong." },
          nomor_nota: { type: "string", description: "Nomor invoice/faktur/nota bila ada." },
          catatan_umum: { type: "string", description: "Catatan singkat jika ada bagian yang buram/perlu dicek." },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                nama_barang: { type: "string" },
                kategori_kode: { type: "string" },
                merk: { type: "string" },
                tipe_model: { type: "string" },
                nomor_seri: { type: "string" },
                jumlah: { type: "integer" },
                harga_total: { type: "number" },
                catatan: { type: "string" }
              },
              required: ["nama_barang", "kategori_kode", "jumlah", "harga_total"]
            }
          }
        },
        required: ["toko", "tanggal_pembelian", "nomor_nota", "items"]
      }
    }
  });
  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error("Model tidak mengembalikan hasil pembacaan nota.");
  }
  let parsedJson;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error("Format hasil pembacaan nota tidak valid. Coba foto yang lebih jelas.");
  }
  const validated = scanNotaResultSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error("Struktur data hasil scan nota tidak sesuai.");
  }
  return {
    ...validated.data,
    items: validated.data.items.filter((item) => item.nama_barang.trim().length > 0).map((item) => ({
      ...item,
      nama_barang: item.nama_barang.trim().slice(0, 250),
      kategori_kode: item.kategori_kode.trim().toUpperCase(),
      merk: item.merk.trim().slice(0, 120),
      tipe_model: item.tipe_model.trim().slice(0, 250),
      nomor_seri: item.nomor_seri.trim().slice(0, 150),
      jumlah: Math.max(1, Math.min(1e4, Math.floor(item.jumlah || 1))),
      harga_total: Math.max(0, Math.round(item.harga_total || 0)),
      catatan: item.catatan.trim().slice(0, 300)
    }))
  };
}

// server/importer.ts
import ExcelJS from "exceljs";
import { z as z2 } from "zod";
var IMPORT_TARGETS = [
  "ruangan",
  "kategori",
  "sumber-dana",
  "kepemilikan",
  "inventaris"
];
var MAX_IMPORT_BYTES = 3 * 1024 * 1024;
var MAX_IMPORT_ROWS = 1e3;
function isValidImportTarget(value) {
  return IMPORT_TARGETS.includes(value);
}
function nowIso2() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function todayDate2() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function safeExcelCell(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  if (value === null || value === void 0) return "";
  const text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    return `'${text}`;
  }
  return text;
}
function normalizeHeader(raw) {
  return raw.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[.*()/]+/g, " ").replace(/[\s_-]+/g, "_").replace(/^_+|_+$/g, "");
}
var HEADER_ALIASES = {
  ruangan: {
    kode: "kode_ruangan",
    kode_ruangan: "kode_ruangan",
    kode_ruang: "kode_ruangan",
    nama: "nama_ruangan",
    nama_ruangan: "nama_ruangan",
    ruangan: "nama_ruangan",
    gedung: "gedung",
    bangunan: "gedung",
    unit: "unit",
    jurusan: "unit",
    unit_jurusan: "unit",
    penanggung_jawab: "penanggung_jawab",
    pj: "penanggung_jawab",
    keterangan: "keterangan",
    catatan: "keterangan",
    aktif: "aktif",
    status: "aktif",
    status_aktif: "aktif"
  },
  kategori: {
    kode: "kode_kategori",
    kode_kategori: "kode_kategori",
    nama: "nama_kategori",
    nama_kategori: "nama_kategori",
    kategori: "nama_kategori",
    keterangan: "keterangan",
    deskripsi: "keterangan",
    catatan: "keterangan",
    aktif: "aktif",
    status: "aktif",
    status_aktif: "aktif"
  },
  "sumber-dana": {
    kode: "kode_sumber_dana",
    kode_sumber_dana: "kode_sumber_dana",
    kode_barcode: "kode_sumber_dana",
    nama: "nama_sumber_dana",
    nama_sumber_dana: "nama_sumber_dana",
    sumber_dana: "nama_sumber_dana",
    keterangan: "keterangan",
    deskripsi: "keterangan",
    catatan: "keterangan",
    aktif: "aktif",
    status: "aktif",
    status_aktif: "aktif"
  },
  kepemilikan: {
    nama: "nama_kepemilikan",
    nama_kepemilikan: "nama_kepemilikan",
    kepemilikan: "nama_kepemilikan",
    status_kepemilikan: "nama_kepemilikan",
    keterangan: "keterangan",
    deskripsi: "keterangan",
    catatan: "keterangan",
    aktif: "aktif",
    status: "aktif",
    status_aktif: "aktif"
  },
  inventaris: {
    kode_inventaris: "kode_inventaris",
    kode: "kode_inventaris",
    nama_barang: "nama_barang",
    nama: "nama_barang",
    barang: "nama_barang",
    kategori: "kategori",
    kode_kategori: "kategori",
    nama_kategori: "kategori",
    merk: "merk",
    merek: "merk",
    brand: "merk",
    tipe_model: "tipe_model",
    tipe: "tipe_model",
    model: "tipe_model",
    nomor_seri: "nomor_seri",
    no_seri: "nomor_seri",
    serial: "nomor_seri",
    serial_number: "nomor_seri",
    jumlah: "jumlah",
    jml: "jumlah",
    qty: "jumlah",
    jumlah_baik: "jumlah_baik",
    baik: "jumlah_baik",
    jumlah_rusak_ringan: "jumlah_rusak_ringan",
    rusak_ringan: "jumlah_rusak_ringan",
    rr: "jumlah_rusak_ringan",
    jumlah_rusak_berat: "jumlah_rusak_berat",
    rusak_berat: "jumlah_rusak_berat",
    rb: "jumlah_rusak_berat",
    ruangan: "ruangan",
    kode_ruangan: "ruangan",
    nama_ruangan: "ruangan",
    lokasi: "ruangan",
    penanggung_jawab: "penanggung_jawab",
    pj: "penanggung_jawab",
    tahun_perolehan: "tahun_perolehan",
    tahun: "tahun_perolehan",
    tanggal_perolehan: "tanggal_perolehan",
    tgl_perolehan: "tanggal_perolehan",
    tanggal: "tanggal_perolehan",
    sumber_dana: "sumber_dana",
    kode_sumber_dana: "sumber_dana",
    nama_sumber_dana: "sumber_dana",
    nilai_perolehan: "nilai_perolehan",
    nilai: "nilai_perolehan",
    harga: "nilai_perolehan",
    harga_total: "nilai_perolehan",
    kepemilikan: "kepemilikan",
    nama_kepemilikan: "kepemilikan",
    status_fisik: "status_fisik",
    status_inventaris: "status_inventaris",
    mode_pelacakan: "mode_pelacakan",
    pelacakan: "mode_pelacakan",
    barcode_mode: "mode_pelacakan",
    keterangan: "keterangan",
    catatan: "keterangan"
  }
};
function parseBooleanCell(raw, defaultVal = true) {
  const v = raw.trim().toLowerCase();
  if (!v) return defaultVal;
  if (["ya", "y", "true", "1", "aktif", "active", "yes"].includes(v)) return true;
  if (["tidak", "t", "n", "false", "0", "nonaktif", "tidak aktif", "inactive", "no"].includes(v)) {
    return false;
  }
  return defaultVal;
}
function parseNumberCell(raw) {
  const cleaned = raw.trim().replace(/^Rp\.?\s*/i, "").replace(/\s+/g, "");
  if (!cleaned) return 0;
  let normalized = cleaned;
  if (cleaned.includes(".") && cleaned.includes(",")) {
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      normalized = cleaned.replaceAll(".", "").replace(",", ".");
    } else {
      normalized = cleaned.replaceAll(",", "");
    }
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replaceAll(".", "");
  } else if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replaceAll(",", "");
  } else if (cleaned.includes(",")) {
    normalized = cleaned.replace(",", ".");
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}
function normalizeDateCell(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return "";
}
function extractExcelCellText(value) {
  if (value === null || value === void 0) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "Aktif" : "Nonaktif";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("result" in value && value.result !== void 0 && value.result !== null) {
      return extractExcelCellText(value.result);
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || "").join("").trim();
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
  }
  return "";
}
function parseCsvText(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const firstLineEnd = cleaned.indexOf("\n");
  const firstLine = firstLineEnd === -1 ? cleaned : cleaned.slice(0, firstLineEnd);
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ";" : ",";
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      if (cleaned[i + 1] === "\n") i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ""));
}
function decodeUploadedFile(filename, dataUrl) {
  const safeName = filename.trim().toLowerCase();
  let ext;
  if (safeName.endsWith(".xlsx")) {
    ext = ".xlsx";
  } else if (safeName.endsWith(".csv")) {
    ext = ".csv";
  } else {
    throw new Error("Format file tidak didukung. Gunakan file .xlsx (Excel) atau .csv.");
  }
  const base64Part = dataUrl.includes(",") ? dataUrl.slice(dataUrl.indexOf(",") + 1) : dataUrl;
  if (!base64Part || base64Part.length > Math.ceil(MAX_IMPORT_BYTES * 4 / 3) + 128) {
    throw new Error("Ukuran file melebihi batas maksimal 3 MB.");
  }
  const buffer = Buffer.from(base64Part, "base64");
  if (buffer.length === 0) {
    throw new Error("File kosong atau tidak dapat dibaca.");
  }
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new Error("Ukuran file melebihi batas maksimal 3 MB.");
  }
  if (ext === ".xlsx") {
    if (buffer.length < 4 || buffer[0] !== 80 || buffer[1] !== 75 || buffer[2] !== 3 || buffer[3] !== 4) {
      throw new Error("Isi file .xlsx tidak valid atau rusak. Gunakan template Excel dari SIMSAR.");
    }
  }
  return { ext, buffer };
}
async function parseUploadRows(target, filename, dataUrl) {
  const { ext, buffer } = decodeUploadedFile(filename, dataUrl);
  const warnings = [];
  let matrix = [];
  if (ext === ".csv") {
    matrix = parseCsvText(buffer.toString("utf8"));
  } else {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new Error("Workbook Excel tidak memiliki sheet data.");
    }
    if (workbook.worksheets.length > 1) {
      warnings.push(`Hanya membaca sheet pertama ("${sheet.name}").`);
    }
    const maxCol = Math.min(sheet.columnCount || 40, 40);
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (matrix.length >= MAX_IMPORT_ROWS + 2) return;
      const values = [];
      for (let c = 1; c <= maxCol; c++) {
        values.push(extractExcelCellText(row.getCell(c).value));
      }
      if (values.some((v) => v !== "")) {
        matrix.push(values);
      }
    });
  }
  if (matrix.length < 2) {
    throw new Error("File harus memiliki 1 baris judul kolom dan minimal 1 baris data.");
  }
  const aliases = HEADER_ALIASES[target];
  const rawHeaders = matrix[0];
  const headerMap = /* @__PURE__ */ new Map();
  rawHeaders.forEach((h, idx) => {
    const norm = normalizeHeader(h);
    const canonical = aliases[norm];
    if (canonical && !Array.from(headerMap.values()).includes(canonical)) {
      headerMap.set(idx, canonical);
    }
  });
  if (headerMap.size === 0) {
    throw new Error(
      'Judul kolom tidak dikenali. Unduh "Template Excel" agar nama kolom sesuai.'
    );
  }
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new Error(`Maksimal ${MAX_IMPORT_ROWS} baris per sekali import.`);
  }
  const rows = [];
  dataRows.forEach((vals, idx) => {
    const fields = /* @__PURE__ */ new Map();
    let hasValue = false;
    headerMap.forEach((canonical, colIdx) => {
      const cell = (vals[colIdx] ?? "").trim();
      const clean = cell.startsWith("'") && /^[=+\-@]/.test(cell.slice(1)) ? cell.slice(1) : cell;
      if (clean !== "") hasValue = true;
      fields.set(canonical, clean);
    });
    if (hasValue) {
      rows.push({
        rowNumber: idx + 2,
        fields
      });
    }
  });
  if (rows.length === 0) {
    throw new Error("Tidak ditemukan baris data yang terisi.");
  }
  return { rows, warnings };
}
function getField(fields, key) {
  return (fields.get(key) ?? "").trim();
}
var ruanganRowSchema = z2.object({
  kode_ruangan: z2.string().trim().min(1, "Kode ruangan wajib diisi").max(40),
  nama_ruangan: z2.string().trim().min(2, "Nama ruangan minimal 2 karakter").max(150),
  gedung: z2.string().trim().max(120),
  unit: z2.string().trim().max(120),
  penanggung_jawab: z2.string().trim().max(150),
  keterangan: z2.string().trim().max(500),
  aktif: z2.boolean()
});
var kategoriRowSchema = z2.object({
  kode_kategori: z2.string().trim().min(1, "Kode kategori wajib diisi").max(40),
  nama_kategori: z2.string().trim().min(2, "Nama kategori minimal 2 karakter").max(150),
  keterangan: z2.string().trim().max(500),
  aktif: z2.boolean()
});
var sumberDanaRowSchema = z2.object({
  kode_sumber_dana: z2.string().trim().min(2, "Kode minimal 2 karakter huruf/angka").max(16),
  nama_sumber_dana: z2.string().trim().min(2, "Nama sumber dana wajib diisi").max(150),
  keterangan: z2.string().trim().max(500),
  aktif: z2.boolean()
});
var kepemilikanRowSchema = z2.object({
  nama_kepemilikan: z2.string().trim().min(2, "Nama kepemilikan wajib diisi").max(150),
  keterangan: z2.string().trim().max(500),
  aktif: z2.boolean()
});
function evaluateRows(db, target, parsedRows, duplicateMode) {
  const seenKeys = /* @__PURE__ */ new Set();
  const actions = [];
  for (const row of parsedRows) {
    const f = row.fields;
    if (target === "ruangan") {
      const kode = getField(f, "kode_ruangan").toUpperCase();
      const parsed = ruanganRowSchema.safeParse({
        kode_ruangan: kode,
        nama_ruangan: getField(f, "nama_ruangan"),
        gedung: getField(f, "gedung"),
        unit: getField(f, "unit"),
        penanggung_jawab: getField(f, "penanggung_jawab"),
        keterangan: getField(f, "keterangan"),
        aktif: parseBooleanCell(getField(f, "aktif"), true)
      });
      if (!parsed.success) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kode || "-",
            title: getField(f, "nama_ruangan") || "-",
            detail: "-",
            message: parsed.error.issues[0]?.message || "Data tidak valid."
          }
        });
        continue;
      }
      if (seenKeys.has(kode)) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kode,
            title: parsed.data.nama_ruangan,
            detail: [parsed.data.gedung, parsed.data.unit].filter(Boolean).join(" \xB7 ") || "-",
            message: `Kode ruangan "${kode}" ganda di dalam file.`
          }
        });
        continue;
      }
      seenKeys.add(kode);
      const existing2 = db.ruangan.find((r) => r.kode_ruangan.toUpperCase() === kode);
      const detail = [parsed.data.gedung, parsed.data.unit, parsed.data.penanggung_jawab].filter(Boolean).join(" \xB7 ") || "-";
      if (existing2) {
        if (duplicateMode === "skip") {
          actions.push({
            kind: "skip",
            preview: {
              rowNumber: row.rowNumber,
              status: "duplikat",
              keyLabel: kode,
              title: parsed.data.nama_ruangan,
              detail,
              message: "Sudah ada \u2014 akan dilewati."
            }
          });
        } else {
          actions.push({
            kind: "update",
            preview: {
              rowNumber: row.rowNumber,
              status: "update",
              keyLabel: kode,
              title: parsed.data.nama_ruangan,
              detail,
              message: "Kode ditemukan \u2014 data akan diperbarui."
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.ruangan.find((r) => r.id === existing2.id);
              if (t) {
                Object.assign(t, parsed.data, { updated_at: ts });
              }
              return {};
            }
          });
        }
      } else {
        actions.push({
          kind: "create",
          preview: {
            rowNumber: row.rowNumber,
            status: "baru",
            keyLabel: kode,
            title: parsed.data.nama_ruangan,
            detail,
            message: "Siap ditambahkan."
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.ruangan.push({
              id: nextId(targetDb, "ruangan"),
              ...parsed.data,
              created_at: ts,
              updated_at: ts
            });
            return {};
          }
        });
      }
      continue;
    }
    if (target === "kategori") {
      const kode = getField(f, "kode_kategori").toUpperCase();
      const parsed = kategoriRowSchema.safeParse({
        kode_kategori: kode,
        nama_kategori: getField(f, "nama_kategori"),
        keterangan: getField(f, "keterangan"),
        aktif: parseBooleanCell(getField(f, "aktif"), true)
      });
      if (!parsed.success) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kode || "-",
            title: getField(f, "nama_kategori") || "-",
            detail: "-",
            message: parsed.error.issues[0]?.message || "Data tidak valid."
          }
        });
        continue;
      }
      if (seenKeys.has(kode)) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kode,
            title: parsed.data.nama_kategori,
            detail: parsed.data.keterangan || "-",
            message: `Kode kategori "${kode}" ganda di dalam file.`
          }
        });
        continue;
      }
      seenKeys.add(kode);
      const existing2 = db.kategori.find((k) => k.kode_kategori.toUpperCase() === kode);
      if (existing2) {
        if (duplicateMode === "skip") {
          actions.push({
            kind: "skip",
            preview: {
              rowNumber: row.rowNumber,
              status: "duplikat",
              keyLabel: kode,
              title: parsed.data.nama_kategori,
              detail: parsed.data.keterangan || "-",
              message: "Sudah ada \u2014 akan dilewati."
            }
          });
        } else {
          actions.push({
            kind: "update",
            preview: {
              rowNumber: row.rowNumber,
              status: "update",
              keyLabel: kode,
              title: parsed.data.nama_kategori,
              detail: parsed.data.keterangan || "-",
              message: "Kode ditemukan \u2014 data akan diperbarui."
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.kategori.find((k) => k.id === existing2.id);
              if (t) Object.assign(t, parsed.data, { updated_at: ts });
              return {};
            }
          });
        }
      } else {
        actions.push({
          kind: "create",
          preview: {
            rowNumber: row.rowNumber,
            status: "baru",
            keyLabel: kode,
            title: parsed.data.nama_kategori,
            detail: parsed.data.keterangan || "-",
            message: "Siap ditambahkan."
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.kategori.push({
              id: nextId(targetDb, "kategori"),
              ...parsed.data,
              created_at: ts,
              updated_at: ts
            });
            return {};
          }
        });
      }
      continue;
    }
    if (target === "sumber-dana") {
      const kode = getField(f, "kode_sumber_dana").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const parsed = sumberDanaRowSchema.safeParse({
        kode_sumber_dana: kode,
        nama_sumber_dana: getField(f, "nama_sumber_dana"),
        keterangan: getField(f, "keterangan"),
        aktif: parseBooleanCell(getField(f, "aktif"), true)
      });
      if (!parsed.success) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kode || "-",
            title: getField(f, "nama_sumber_dana") || "-",
            detail: "-",
            message: parsed.error.issues[0]?.message || "Data tidak valid."
          }
        });
        continue;
      }
      if (seenKeys.has(kode)) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kode,
            title: parsed.data.nama_sumber_dana,
            detail: parsed.data.keterangan || "-",
            message: `Kode sumber dana "${kode}" ganda di dalam file.`
          }
        });
        continue;
      }
      seenKeys.add(kode);
      const existing2 = db.sumber_dana.find((s) => s.kode_sumber_dana.toUpperCase() === kode);
      if (existing2) {
        if (duplicateMode === "skip") {
          actions.push({
            kind: "skip",
            preview: {
              rowNumber: row.rowNumber,
              status: "duplikat",
              keyLabel: kode,
              title: parsed.data.nama_sumber_dana,
              detail: parsed.data.keterangan || "-",
              message: "Sudah ada \u2014 akan dilewati."
            }
          });
        } else {
          actions.push({
            kind: "update",
            preview: {
              rowNumber: row.rowNumber,
              status: "update",
              keyLabel: kode,
              title: parsed.data.nama_sumber_dana,
              detail: parsed.data.keterangan || "-",
              message: "Kode ditemukan \u2014 data akan diperbarui."
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.sumber_dana.find((s) => s.id === existing2.id);
              if (t) Object.assign(t, parsed.data, { updated_at: ts });
              return {};
            }
          });
        }
      } else {
        actions.push({
          kind: "create",
          preview: {
            rowNumber: row.rowNumber,
            status: "baru",
            keyLabel: kode,
            title: parsed.data.nama_sumber_dana,
            detail: parsed.data.keterangan || "-",
            message: "Siap ditambahkan."
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.sumber_dana.push({
              id: nextId(targetDb, "sumber_dana"),
              ...parsed.data,
              created_at: ts,
              updated_at: ts
            });
            return {};
          }
        });
      }
      continue;
    }
    if (target === "kepemilikan") {
      const nama = getField(f, "nama_kepemilikan");
      const key = nama.toLowerCase();
      const parsed = kepemilikanRowSchema.safeParse({
        nama_kepemilikan: nama,
        keterangan: getField(f, "keterangan"),
        aktif: parseBooleanCell(getField(f, "aktif"), true)
      });
      if (!parsed.success) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: "-",
            title: nama || "-",
            detail: "-",
            message: parsed.error.issues[0]?.message || "Data tidak valid."
          }
        });
        continue;
      }
      if (seenKeys.has(key)) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: "-",
            title: parsed.data.nama_kepemilikan,
            detail: parsed.data.keterangan || "-",
            message: `Nama kepemilikan "${nama}" ganda di dalam file.`
          }
        });
        continue;
      }
      seenKeys.add(key);
      const existing2 = db.kepemilikan.find((k) => k.nama_kepemilikan.toLowerCase() === key);
      if (existing2) {
        if (duplicateMode === "skip") {
          actions.push({
            kind: "skip",
            preview: {
              rowNumber: row.rowNumber,
              status: "duplikat",
              keyLabel: "-",
              title: parsed.data.nama_kepemilikan,
              detail: parsed.data.keterangan || "-",
              message: "Sudah ada \u2014 akan dilewati."
            }
          });
        } else {
          actions.push({
            kind: "update",
            preview: {
              rowNumber: row.rowNumber,
              status: "update",
              keyLabel: "-",
              title: parsed.data.nama_kepemilikan,
              detail: parsed.data.keterangan || "-",
              message: "Nama ditemukan \u2014 data akan diperbarui."
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.kepemilikan.find((k) => k.id === existing2.id);
              if (t) Object.assign(t, parsed.data, { updated_at: ts });
              return {};
            }
          });
        }
      } else {
        actions.push({
          kind: "create",
          preview: {
            rowNumber: row.rowNumber,
            status: "baru",
            keyLabel: "-",
            title: parsed.data.nama_kepemilikan,
            detail: parsed.data.keterangan || "-",
            message: "Siap ditambahkan."
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.kepemilikan.push({
              id: nextId(targetDb, "kepemilikan"),
              ...parsed.data,
              created_at: ts,
              updated_at: ts
            });
            return {};
          }
        });
      }
      continue;
    }
    const kodeInv = getField(f, "kode_inventaris").toUpperCase();
    const namaBarang = getField(f, "nama_barang");
    const katRef = getField(f, "kategori");
    const roomRef = getField(f, "ruangan");
    const sdRef = getField(f, "sumber_dana");
    const milikRef = getField(f, "kepemilikan");
    if (namaBarang.length < 2) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang || "-",
          detail: roomRef || "-",
          message: "Nama barang minimal 2 karakter."
        }
      });
      continue;
    }
    if (namaBarang.length > 250) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang.slice(0, 40),
          detail: roomRef || "-",
          message: "Nama barang maksimal 250 karakter."
        }
      });
      continue;
    }
    const kategori = db.kategori.find(
      (k) => k.kode_kategori.toLowerCase() === katRef.toLowerCase() || k.nama_kategori.toLowerCase() === katRef.toLowerCase()
    );
    if (!kategori) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang,
          detail: katRef || "-",
          message: `Kategori "${katRef || "(kosong)"}" tidak ditemukan di Master Kategori.`
        }
      });
      continue;
    }
    const ruangan = db.ruangan.find(
      (r) => r.kode_ruangan.toLowerCase() === roomRef.toLowerCase() || r.nama_ruangan.toLowerCase() === roomRef.toLowerCase()
    );
    if (!ruangan) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang,
          detail: roomRef || "-",
          message: `Ruangan "${roomRef || "(kosong)"}" tidak ditemukan di Master Ruangan.`
        }
      });
      continue;
    }
    let sumberDanaId = null;
    if (sdRef) {
      const sd = db.sumber_dana.find(
        (s) => s.kode_sumber_dana.toLowerCase() === sdRef.toLowerCase() || s.nama_sumber_dana.toLowerCase() === sdRef.toLowerCase()
      );
      if (!sd) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kodeInv || "AUTO",
            title: namaBarang,
            detail: sdRef,
            message: `Sumber dana "${sdRef}" tidak ditemukan di Master Sumber Dana.`
          }
        });
        continue;
      }
      sumberDanaId = sd.id;
    }
    let kepemilikanId = null;
    if (milikRef) {
      const kp = db.kepemilikan.find(
        (k) => k.nama_kepemilikan.toLowerCase() === milikRef.toLowerCase()
      );
      if (!kp) {
        actions.push({
          kind: "error",
          preview: {
            rowNumber: row.rowNumber,
            status: "error",
            keyLabel: kodeInv || "AUTO",
            title: namaBarang,
            detail: milikRef,
            message: `Kepemilikan "${milikRef}" tidak ditemukan di Master Kepemilikan.`
          }
        });
        continue;
      }
      kepemilikanId = kp.id;
    }
    const jumlahRaw = getField(f, "jumlah");
    const jumlah = Math.floor(parseNumberCell(jumlahRaw || "1"));
    if (!Number.isFinite(jumlah) || jumlah < 1 || jumlah > 1e4) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: "Jumlah harus berupa angka antara 1 sampai 10.000."
        }
      });
      continue;
    }
    const rr = Math.max(0, Math.floor(parseNumberCell(getField(f, "jumlah_rusak_ringan") || "0") || 0));
    const rb = Math.max(0, Math.floor(parseNumberCell(getField(f, "jumlah_rusak_berat") || "0") || 0));
    if (rr + rb > jumlah) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: `Rusak ringan (${rr}) + rusak berat (${rb}) melebihi jumlah (${jumlah}).`
        }
      });
      continue;
    }
    const baik = jumlah - rr - rb;
    const currentYear = (/* @__PURE__ */ new Date()).getFullYear();
    const tahunParsed = Math.floor(
      parseNumberCell(getField(f, "tahun_perolehan") || String(currentYear))
    );
    const tahun = Number.isFinite(tahunParsed) && tahunParsed >= 1980 && tahunParsed <= 2100 ? tahunParsed : currentYear;
    const nilaiParsed = parseNumberCell(getField(f, "nilai_perolehan") || "0");
    if (!Number.isFinite(nilaiParsed) || nilaiParsed < 0 || nilaiParsed > 999999999999) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: "Nilai perolehan tidak valid."
        }
      });
      continue;
    }
    const rawMode = getField(f, "mode_pelacakan").toLowerCase();
    const modePelacakan = rawMode.includes("kolek") ? "kolektif" : "unit";
    const rawFisik = getField(f, "status_fisik").toLowerCase();
    const statusFisik = rawFisik === "hilang" ? "Hilang" : "Ada";
    const rawStatusInv = getField(f, "status_inventaris").toLowerCase();
    const statusInventaris = rawStatusInv.includes("hapus") ? "Dihapuskan" : rawStatusInv.includes("tidak") || rawStatusInv.includes("non") ? "Tidak Aktif" : "Aktif";
    const tglPerolehan = normalizeDateCell(getField(f, "tanggal_perolehan")) || todayDate2();
    const merk = getField(f, "merk").slice(0, 120);
    const tipeModel = getField(f, "tipe_model").slice(0, 250);
    const nomorSeri = getField(f, "nomor_seri").slice(0, 150);
    const pj = getField(f, "penanggung_jawab").slice(0, 150);
    const keterangan = getField(f, "keterangan").slice(0, 2e3);
    const kondisi = computeKondisi(rr, rb);
    if (kodeInv && seenKeys.has(kodeInv)) {
      actions.push({
        kind: "error",
        preview: {
          rowNumber: row.rowNumber,
          status: "error",
          keyLabel: kodeInv,
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: `Kode inventaris "${kodeInv}" ganda di dalam file.`
        }
      });
      continue;
    }
    if (kodeInv) seenKeys.add(kodeInv);
    const existing = kodeInv ? db.inventaris.find((i) => i.kode_inventaris.toUpperCase() === kodeInv) : void 0;
    const detailStr = `${ruangan.nama_ruangan} \xB7 ${kategori.kode_kategori} \xB7 ${jumlah} unit (${modePelacakan})`;
    if (existing) {
      if (duplicateMode === "skip") {
        actions.push({
          kind: "skip",
          preview: {
            rowNumber: row.rowNumber,
            status: "duplikat",
            keyLabel: kodeInv,
            title: namaBarang,
            detail: detailStr,
            message: "Kode sudah ada \u2014 akan dilewati."
          }
        });
      } else {
        actions.push({
          kind: "update",
          preview: {
            rowNumber: row.rowNumber,
            status: "update",
            keyLabel: kodeInv,
            title: namaBarang,
            detail: detailStr,
            message: "Kode ditemukan \u2014 data barang akan diperbarui."
          },
          apply: (targetDb, actorId, ts) => {
            const targetItem = targetDb.inventaris.find((i) => i.id === existing.id);
            if (!targetItem) return {};
            const adjusted = adjustConditionCounts(targetItem, jumlah, baik, rr, rb);
            const oldRoom = targetItem.ruangan_id;
            const oldPj = targetItem.penanggung_jawab;
            targetItem.nama_barang = namaBarang;
            targetItem.kategori_id = kategori.id;
            targetItem.merk = merk;
            targetItem.tipe_model = tipeModel;
            targetItem.nomor_seri = nomorSeri;
            targetItem.jumlah = jumlah;
            targetItem.jumlah_baik = adjusted.jumlah_baik;
            targetItem.jumlah_rusak_ringan = adjusted.jumlah_rusak_ringan;
            targetItem.jumlah_rusak_berat = adjusted.jumlah_rusak_berat;
            targetItem.kondisi = adjusted.kondisi;
            targetItem.ruangan_id = ruangan.id;
            targetItem.penanggung_jawab = pj;
            targetItem.tahun_perolehan = tahun;
            targetItem.tanggal_perolehan = tglPerolehan;
            targetItem.sumber_dana_id = sumberDanaId;
            targetItem.nilai_perolehan = nilaiParsed;
            targetItem.kepemilikan_id = kepemilikanId;
            targetItem.status_fisik = statusFisik;
            targetItem.status_inventaris = statusInventaris;
            targetItem.mode_pelacakan = modePelacakan;
            targetItem.keterangan = keterangan;
            targetItem.updated_at = ts;
            let barcodesGenerated = 0;
            if (modePelacakan === "unit") {
              const createdUnits = generateUnitsForItem(targetDb, targetItem, targetItem.jumlah);
              barcodesGenerated = createdUnits.length;
            }
            targetDb.inventaris_riwayat.push({
              id: nextId(targetDb, "inventaris_riwayat"),
              inventaris_id: targetItem.id,
              berita_acara_id: null,
              jenis_transaksi: "Pembaruan via Import Excel",
              pj_lama: oldPj || "-",
              pj_baru: targetItem.penanggung_jawab || "-",
              ruangan_lama_id: oldRoom,
              ruangan_baru_id: targetItem.ruangan_id,
              jumlah: targetItem.jumlah,
              kondisi: targetItem.kondisi,
              tanggal: todayDate2(),
              keterangan: "Diperbarui dari unggahan Excel/CSV.",
              created_by: actorId,
              created_at: ts
            });
            return { barcodesGenerated };
          }
        });
      }
    } else {
      actions.push({
        kind: "create",
        preview: {
          rowNumber: row.rowNumber,
          status: "baru",
          keyLabel: kodeInv || "AUTO",
          title: namaBarang,
          detail: detailStr,
          message: modePelacakan === "unit" ? `Siap ditambahkan + ${jumlah} barcode unit otomatis.` : "Siap ditambahkan (mode kolektif)."
        },
        apply: (targetDb, actorId, ts) => {
          const finalKode = kodeInv || nextKodeInventaris(targetDb, tahun);
          const item = {
            id: nextId(targetDb, "inventaris"),
            kode_inventaris: finalKode,
            nama_barang: namaBarang,
            kategori_id: kategori.id,
            merk,
            tipe_model: tipeModel,
            nomor_seri: nomorSeri,
            jumlah,
            jumlah_baik: baik,
            jumlah_rusak_ringan: rr,
            jumlah_rusak_berat: rb,
            ruangan_id: ruangan.id,
            penanggung_jawab: pj,
            tahun_perolehan: tahun,
            tanggal_perolehan: tglPerolehan,
            sumber_dana_id: sumberDanaId,
            nilai_perolehan: nilaiParsed,
            kepemilikan_id: kepemilikanId,
            kondisi,
            status_fisik: statusFisik,
            status_inventaris: statusInventaris,
            mode_pelacakan: modePelacakan,
            tanggal_verifikasi: null,
            verified_by: null,
            keterangan,
            created_by: actorId,
            created_at: ts,
            updated_at: ts
          };
          targetDb.inventaris.push(item);
          let barcodesGenerated = 0;
          if (item.mode_pelacakan === "unit") {
            const createdUnits = generateUnitsForItem(targetDb, item, item.jumlah);
            barcodesGenerated = createdUnits.length;
          }
          targetDb.inventaris_riwayat.push({
            id: nextId(targetDb, "inventaris_riwayat"),
            inventaris_id: item.id,
            berita_acara_id: null,
            jenis_transaksi: "Pencatatan Awal (Import)",
            pj_lama: "-",
            pj_baru: item.penanggung_jawab || "-",
            ruangan_lama_id: null,
            ruangan_baru_id: item.ruangan_id,
            jumlah: item.jumlah,
            kondisi: item.kondisi,
            tanggal: todayDate2(),
            keterangan: "Diimpor secara massal melalui file Excel/CSV.",
            created_by: actorId,
            created_at: ts
          });
          return { barcodesGenerated };
        }
      });
    }
  }
  return actions;
}
async function previewImportFile(db, target, filename, dataUrl, duplicateMode) {
  const { rows, warnings } = await parseUploadRows(target, filename, dataUrl);
  const actions = evaluateRows(db, target, rows, duplicateMode);
  const summary = { baru: 0, update: 0, duplikat: 0, error: 0 };
  for (const a of actions) {
    if (a.preview.status === "baru") summary.baru += 1;
    else if (a.preview.status === "update") summary.update += 1;
    else if (a.preview.status === "duplikat") summary.duplikat += 1;
    else summary.error += 1;
  }
  return {
    target,
    filename,
    totalRows: actions.length,
    summary,
    warnings,
    rows: actions.map((a) => a.preview)
  };
}
async function commitImportFile(db, target, filename, dataUrl, duplicateMode, actorId) {
  const { rows } = await parseUploadRows(target, filename, dataUrl);
  const actions = evaluateRows(db, target, rows, duplicateMode);
  const ts = nowIso2();
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;
  let barcodesGenerated = 0;
  const sampleErrors = [];
  for (const a of actions) {
    if (a.kind === "error") {
      errors += 1;
      if (sampleErrors.length < 5) {
        sampleErrors.push(`Baris ${a.preview.rowNumber}: ${a.preview.message}`);
      }
      continue;
    }
    if (a.kind === "skip") {
      skipped += 1;
      continue;
    }
    const res = a.apply(db, actorId, ts);
    if (res.barcodesGenerated) barcodesGenerated += res.barcodesGenerated;
    if (a.kind === "create") created += 1;
    else updated += 1;
  }
  return {
    target,
    created,
    updated,
    skipped,
    errors,
    barcodesGenerated,
    sampleErrors
  };
}
function styleHeaderRow(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF2B1463" }
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FF4C1D95" } }
    };
  });
}
function styleExampleRow(row) {
  row.height = 20;
  row.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF3F0FF" }
    };
    cell.font = { color: { argb: "FF334155" }, size: 10 };
  });
}
async function buildTemplateBuffer(db, target) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SIMSAR SMK Negeri 1 Geger";
  wb.created = /* @__PURE__ */ new Date();
  const sheet = wb.addWorksheet("Data Import", {
    views: [{ state: "frozen", ySplit: 1 }]
  });
  const guide = wb.addWorksheet("Petunjuk");
  guide.columns = [
    { header: "Kolom", key: "kolom", width: 24 },
    { header: "Wajib?", key: "wajib", width: 12 },
    { header: "Keterangan / Nilai yang Diizinkan", key: "ket", width: 64 }
  ];
  styleHeaderRow(guide.getRow(1));
  if (target === "ruangan") {
    sheet.columns = [
      { header: "kode_ruangan", key: "kode_ruangan", width: 18 },
      { header: "nama_ruangan", key: "nama_ruangan", width: 28 },
      { header: "gedung", key: "gedung", width: 20 },
      { header: "unit", key: "unit", width: 20 },
      { header: "penanggung_jawab", key: "penanggung_jawab", width: 24 },
      { header: "keterangan", key: "keterangan", width: 32 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    const r1 = sheet.addRow({
      kode_ruangan: "R-TKJ-02",
      nama_ruangan: "Lab TKJ 2",
      gedung: "Gedung Utama",
      unit: "TKJ",
      penanggung_jawab: "Kepala Lab TKJ 2",
      keterangan: "Contoh baris \u2014 silakan ubah/hapus sebelum import",
      aktif: "Aktif"
    });
    styleExampleRow(r1);
    const r2 = sheet.addRow({
      kode_ruangan: "R-RPL-01",
      nama_ruangan: "Lab RPL 1",
      gedung: "Gedung B",
      unit: "RPL",
      penanggung_jawab: "",
      keterangan: "",
      aktif: "Aktif"
    });
    styleExampleRow(r2);
    guide.addRows([
      { kolom: "kode_ruangan", wajib: "Wajib", ket: "Kode unik ruangan, huruf besar/angka/tanda hubung (contoh: R-TKJ-02)." },
      { kolom: "nama_ruangan", wajib: "Wajib", ket: "Nama lengkap ruangan (minimal 2 karakter)." },
      { kolom: "gedung", wajib: "Opsional", ket: "Nama gedung lokasi ruangan." },
      { kolom: "unit", wajib: "Opsional", ket: "Nama jurusan, program keahlian, atau unit kerja." },
      { kolom: "penanggung_jawab", wajib: "Opsional", ket: "Nama/jabatan penanggung jawab ruangan." },
      { kolom: "keterangan", wajib: "Opsional", ket: "Catatan tambahan mengenai ruangan." },
      { kolom: "aktif", wajib: "Opsional", ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak". Kosong dianggap Aktif.' }
    ]);
    return { filename: "template-import-ruangan.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }
  if (target === "kategori") {
    sheet.columns = [
      { header: "kode_kategori", key: "kode_kategori", width: 18 },
      { header: "nama_kategori", key: "nama_kategori", width: 28 },
      { header: "keterangan", key: "keterangan", width: 42 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    styleExampleRow(
      sheet.addRow({
        kode_kategori: "JARINGAN",
        nama_kategori: "Perangkat Jaringan",
        keterangan: "Router, switch, access point, rack server (contoh)",
        aktif: "Aktif"
      })
    );
    guide.addRows([
      { kolom: "kode_kategori", wajib: "Wajib", ket: "Kode unik kategori (contoh: KOMJAR, AV, FURN)." },
      { kolom: "nama_kategori", wajib: "Wajib", ket: "Nama kategori barang (minimal 2 karakter)." },
      { kolom: "keterangan", wajib: "Opsional", ket: "Penjelasan cakupan barang pada kategori ini." },
      { kolom: "aktif", wajib: "Opsional", ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak".' }
    ]);
    return { filename: "template-import-kategori.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }
  if (target === "sumber-dana") {
    sheet.columns = [
      { header: "kode_sumber_dana", key: "kode_sumber_dana", width: 20 },
      { header: "nama_sumber_dana", key: "nama_sumber_dana", width: 28 },
      { header: "keterangan", key: "keterangan", width: 42 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    styleExampleRow(
      sheet.addRow({
        kode_sumber_dana: "BLUD",
        nama_sumber_dana: "BLUD Sekolah",
        keterangan: "Dipakai sebagai awalan barcode Code 128 (contoh)",
        aktif: "Aktif"
      })
    );
    guide.addRows([
      { kolom: "kode_sumber_dana", wajib: "Wajib", ket: "Kode singkat huruf/angka tanpa spasi (2\u201316 karakter), menjadi awalan barcode Code 128." },
      { kolom: "nama_sumber_dana", wajib: "Wajib", ket: "Nama resmi sumber anggaran." },
      { kolom: "keterangan", wajib: "Opsional", ket: "Penjelasan sumber dana." },
      { kolom: "aktif", wajib: "Opsional", ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak".' }
    ]);
    return { filename: "template-import-sumber-dana.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }
  if (target === "kepemilikan") {
    sheet.columns = [
      { header: "nama_kepemilikan", key: "nama_kepemilikan", width: 28 },
      { header: "keterangan", key: "keterangan", width: 46 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    styleExampleRow(
      sheet.addRow({
        nama_kepemilikan: "Sewa Pakai",
        keterangan: "Aset sewa jangka panjang dari pihak ketiga (contoh)",
        aktif: "Aktif"
      })
    );
    guide.addRows([
      { kolom: "nama_kepemilikan", wajib: "Wajib", ket: "Nama status kepemilikan unik (minimal 2 karakter)." },
      { kolom: "keterangan", wajib: "Opsional", ket: "Penjelasan hukum/administrasi kepemilikan." },
      { kolom: "aktif", wajib: "Opsional", ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak".' }
    ]);
    return { filename: "template-import-kepemilikan.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }
  const sampleRoom = db.ruangan[0]?.kode_ruangan || "R-TKJ-01";
  const sampleKat = db.kategori.find((k) => k.kode_kategori === "KOMJAR")?.kode_kategori || db.kategori[0]?.kode_kategori || "KOMJAR";
  const sampleSd = db.sumber_dana.find((s) => s.kode_sumber_dana === "BOS")?.kode_sumber_dana || db.sumber_dana[0]?.kode_sumber_dana || "BOS";
  const sampleKp = db.kepemilikan[0]?.nama_kepemilikan || "Milik Sekolah";
  sheet.columns = [
    { header: "kode_inventaris", key: "kode_inventaris", width: 18 },
    { header: "nama_barang", key: "nama_barang", width: 28 },
    { header: "kategori", key: "kategori", width: 14 },
    { header: "merk", key: "merk", width: 16 },
    { header: "tipe_model", key: "tipe_model", width: 22 },
    { header: "nomor_seri", key: "nomor_seri", width: 20 },
    { header: "jumlah", key: "jumlah", width: 10 },
    { header: "jumlah_rusak_ringan", key: "jumlah_rusak_ringan", width: 20 },
    { header: "jumlah_rusak_berat", key: "jumlah_rusak_berat", width: 19 },
    { header: "ruangan", key: "ruangan", width: 16 },
    { header: "penanggung_jawab", key: "penanggung_jawab", width: 22 },
    { header: "tahun_perolehan", key: "tahun_perolehan", width: 16 },
    { header: "tanggal_perolehan", key: "tanggal_perolehan", width: 18 },
    { header: "sumber_dana", key: "sumber_dana", width: 15 },
    { header: "nilai_perolehan", key: "nilai_perolehan", width: 18 },
    { header: "kepemilikan", key: "kepemilikan", width: 18 },
    { header: "mode_pelacakan", key: "mode_pelacakan", width: 16 },
    { header: "status_fisik", key: "status_fisik", width: 14 },
    { header: "status_inventaris", key: "status_inventaris", width: 18 },
    { header: "keterangan", key: "keterangan", width: 32 }
  ];
  styleHeaderRow(sheet.getRow(1));
  styleExampleRow(
    sheet.addRow({
      kode_inventaris: "",
      nama_barang: "Laptop Praktik Siswa (Contoh)",
      kategori: sampleKat,
      merk: "Lenovo",
      tipe_model: "ThinkPad E14",
      nomor_seri: "",
      jumlah: 2,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan: sampleRoom,
      penanggung_jawab: "Kepala Lab TKJ",
      tahun_perolehan: (/* @__PURE__ */ new Date()).getFullYear(),
      tanggal_perolehan: todayDate2(),
      sumber_dana: sampleSd,
      nilai_perolehan: 18e6,
      kepemilikan: sampleKp,
      mode_pelacakan: "unit",
      status_fisik: "Ada",
      status_inventaris: "Aktif",
      keterangan: "Hapus baris contoh sebelum upload data asli"
    })
  );
  guide.addRows([
    { kolom: "kode_inventaris", wajib: "Opsional", ket: "Kosongkan agar dibuat otomatis (INV-TAHUN-XXXXXX). Isi jika ingin memperbarui barang yang sudah ada." },
    { kolom: "nama_barang", wajib: "Wajib", ket: "Nama barang inventaris (minimal 2 karakter)." },
    { kolom: "kategori", wajib: "Wajib", ket: 'Kode atau nama kategori sesuai sheet "Referensi Master".' },
    { kolom: "merk / tipe_model / nomor_seri", wajib: "Opsional", ket: "Informasi spesifikasi dan nomor seri barang." },
    { kolom: "jumlah", wajib: "Wajib", ket: "Total kuantitas barang (angka 1 sampai 10.000)." },
    { kolom: "jumlah_rusak_ringan / jumlah_rusak_berat", wajib: "Opsional", ket: "Jumlah unit rusak. Jumlah baik & kondisi umum dihitung otomatis." },
    { kolom: "ruangan", wajib: "Wajib", ket: 'Kode atau nama ruangan sesuai sheet "Referensi Master".' },
    { kolom: "penanggung_jawab", wajib: "Opsional", ket: "Nama atau jabatan penanggung jawab." },
    { kolom: "tahun_perolehan", wajib: "Opsional", ket: "4 digit tahun (default: tahun sekarang)." },
    { kolom: "tanggal_perolehan", wajib: "Opsional", ket: "Format YYYY-MM-DD (contoh: 2026-08-15)." },
    { kolom: "sumber_dana", wajib: "Opsional", ket: 'Kode atau nama sumber dana sesuai sheet "Referensi Master".' },
    { kolom: "nilai_perolehan", wajib: "Opsional", ket: "Total harga perolehan dalam Rupiah (angka tanpa Rp)." },
    { kolom: "kepemilikan", wajib: "Opsional", ket: 'Nama status kepemilikan sesuai sheet "Referensi Master".' },
    { kolom: "mode_pelacakan", wajib: "Opsional", ket: 'Isi "unit" (otomatis buat barcode Code 128 per unit) atau "kolektif".' },
    { kolom: "status_fisik", wajib: "Opsional", ket: 'Isi "Ada" atau "Hilang".' },
    { kolom: "status_inventaris", wajib: "Opsional", ket: 'Isi "Aktif", "Tidak Aktif", atau "Dihapuskan".' }
  ]);
  const ref = wb.addWorksheet("Referensi Master");
  ref.columns = [
    { header: "Jenis", key: "jenis", width: 16 },
    { header: "Kode", key: "kode", width: 18 },
    { header: "Nama", key: "nama", width: 32 }
  ];
  styleHeaderRow(ref.getRow(1));
  for (const r of db.ruangan) {
    ref.addRow({ jenis: "Ruangan", kode: safeExcelCell(r.kode_ruangan), nama: safeExcelCell(r.nama_ruangan) });
  }
  for (const k of db.kategori) {
    ref.addRow({ jenis: "Kategori", kode: safeExcelCell(k.kode_kategori), nama: safeExcelCell(k.nama_kategori) });
  }
  for (const s of db.sumber_dana) {
    ref.addRow({ jenis: "Sumber Dana", kode: safeExcelCell(s.kode_sumber_dana), nama: safeExcelCell(s.nama_sumber_dana) });
  }
  for (const p of db.kepemilikan) {
    ref.addRow({ jenis: "Kepemilikan", kode: "-", nama: safeExcelCell(p.nama_kepemilikan) });
  }
  return { filename: "template-import-inventaris.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}
async function buildExportBuffer(db, target) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SIMSAR SMK Negeri 1 Geger";
  const sheet = wb.addWorksheet("Data", {
    views: [{ state: "frozen", ySplit: 1 }]
  });
  if (target === "ruangan") {
    sheet.columns = [
      { header: "kode_ruangan", key: "kode_ruangan", width: 18 },
      { header: "nama_ruangan", key: "nama_ruangan", width: 28 },
      { header: "gedung", key: "gedung", width: 20 },
      { header: "unit", key: "unit", width: 20 },
      { header: "penanggung_jawab", key: "penanggung_jawab", width: 24 },
      { header: "keterangan", key: "keterangan", width: 32 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    for (const r of db.ruangan) {
      sheet.addRow({
        kode_ruangan: safeExcelCell(r.kode_ruangan),
        nama_ruangan: safeExcelCell(r.nama_ruangan),
        gedung: safeExcelCell(r.gedung),
        unit: safeExcelCell(r.unit),
        penanggung_jawab: safeExcelCell(r.penanggung_jawab),
        keterangan: safeExcelCell(r.keterangan),
        aktif: r.aktif ? "Aktif" : "Nonaktif"
      });
    }
    return {
      filename: `simsar-ruangan-${todayDate2()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer())
    };
  }
  if (target === "kategori") {
    sheet.columns = [
      { header: "kode_kategori", key: "kode_kategori", width: 18 },
      { header: "nama_kategori", key: "nama_kategori", width: 28 },
      { header: "keterangan", key: "keterangan", width: 42 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    for (const k of db.kategori) {
      sheet.addRow({
        kode_kategori: safeExcelCell(k.kode_kategori),
        nama_kategori: safeExcelCell(k.nama_kategori),
        keterangan: safeExcelCell(k.keterangan),
        aktif: k.aktif ? "Aktif" : "Nonaktif"
      });
    }
    return {
      filename: `simsar-kategori-${todayDate2()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer())
    };
  }
  if (target === "sumber-dana") {
    sheet.columns = [
      { header: "kode_sumber_dana", key: "kode_sumber_dana", width: 20 },
      { header: "nama_sumber_dana", key: "nama_sumber_dana", width: 28 },
      { header: "keterangan", key: "keterangan", width: 42 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    for (const s of db.sumber_dana) {
      sheet.addRow({
        kode_sumber_dana: safeExcelCell(s.kode_sumber_dana),
        nama_sumber_dana: safeExcelCell(s.nama_sumber_dana),
        keterangan: safeExcelCell(s.keterangan),
        aktif: s.aktif ? "Aktif" : "Nonaktif"
      });
    }
    return {
      filename: `simsar-sumber-dana-${todayDate2()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer())
    };
  }
  if (target === "kepemilikan") {
    sheet.columns = [
      { header: "nama_kepemilikan", key: "nama_kepemilikan", width: 28 },
      { header: "keterangan", key: "keterangan", width: 46 },
      { header: "aktif", key: "aktif", width: 12 }
    ];
    styleHeaderRow(sheet.getRow(1));
    for (const p of db.kepemilikan) {
      sheet.addRow({
        nama_kepemilikan: safeExcelCell(p.nama_kepemilikan),
        keterangan: safeExcelCell(p.keterangan),
        aktif: p.aktif ? "Aktif" : "Nonaktif"
      });
    }
    return {
      filename: `simsar-kepemilikan-${todayDate2()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer())
    };
  }
  sheet.columns = [
    { header: "kode_inventaris", key: "kode_inventaris", width: 18 },
    { header: "nama_barang", key: "nama_barang", width: 28 },
    { header: "kategori", key: "kategori", width: 14 },
    { header: "merk", key: "merk", width: 16 },
    { header: "tipe_model", key: "tipe_model", width: 22 },
    { header: "nomor_seri", key: "nomor_seri", width: 20 },
    { header: "jumlah", key: "jumlah", width: 10 },
    { header: "jumlah_rusak_ringan", key: "jumlah_rusak_ringan", width: 20 },
    { header: "jumlah_rusak_berat", key: "jumlah_rusak_berat", width: 19 },
    { header: "ruangan", key: "ruangan", width: 16 },
    { header: "penanggung_jawab", key: "penanggung_jawab", width: 22 },
    { header: "tahun_perolehan", key: "tahun_perolehan", width: 16 },
    { header: "tanggal_perolehan", key: "tanggal_perolehan", width: 18 },
    { header: "sumber_dana", key: "sumber_dana", width: 15 },
    { header: "nilai_perolehan", key: "nilai_perolehan", width: 18 },
    { header: "kepemilikan", key: "kepemilikan", width: 18 },
    { header: "mode_pelacakan", key: "mode_pelacakan", width: 16 },
    { header: "status_fisik", key: "status_fisik", width: 14 },
    { header: "status_inventaris", key: "status_inventaris", width: 18 },
    { header: "keterangan", key: "keterangan", width: 32 }
  ];
  styleHeaderRow(sheet.getRow(1));
  for (const i of db.inventaris) {
    const kat = db.kategori.find((k) => k.id === i.kategori_id)?.kode_kategori || "";
    const room = db.ruangan.find((r) => r.id === i.ruangan_id)?.kode_ruangan || "";
    const sd = db.sumber_dana.find((s) => s.id === i.sumber_dana_id)?.kode_sumber_dana || "";
    const kp = db.kepemilikan.find((k) => k.id === i.kepemilikan_id)?.nama_kepemilikan || "";
    sheet.addRow({
      kode_inventaris: safeExcelCell(i.kode_inventaris),
      nama_barang: safeExcelCell(i.nama_barang),
      kategori: safeExcelCell(kat),
      merk: safeExcelCell(i.merk),
      tipe_model: safeExcelCell(i.tipe_model),
      nomor_seri: safeExcelCell(i.nomor_seri),
      jumlah: i.jumlah,
      jumlah_rusak_ringan: i.jumlah_rusak_ringan,
      jumlah_rusak_berat: i.jumlah_rusak_berat,
      ruangan: safeExcelCell(room),
      penanggung_jawab: safeExcelCell(i.penanggung_jawab),
      tahun_perolehan: i.tahun_perolehan,
      tanggal_perolehan: safeExcelCell(i.tanggal_perolehan),
      sumber_dana: safeExcelCell(sd),
      nilai_perolehan: i.nilai_perolehan,
      kepemilikan: safeExcelCell(kp),
      mode_pelacakan: safeExcelCell(i.mode_pelacakan),
      status_fisik: safeExcelCell(i.status_fisik),
      status_inventaris: safeExcelCell(i.status_inventaris),
      keterangan: safeExcelCell(i.keterangan)
    });
  }
  return {
    filename: `simsar-inventaris-${todayDate2()}.xlsx`,
    buffer: Buffer.from(await wb.xlsx.writeBuffer())
  };
}

// server/updater.ts
import { execFile } from "child_process";
import fs2 from "fs";
import path2 from "path";
import { promisify } from "util";
var execFileAsync = promisify(execFile);
var APP_ROOT = process.cwd();
var SAFE_BRANCH_RE = /^[a-zA-Z0-9._/-]{1,80}$/;
var SAFE_OWNER_REPO_RE = /^[a-zA-Z0-9._-]{1,100}$/;
var updateInProgress = false;
function readAppVersion() {
  try {
    const pkgPath = path2.resolve(APP_ROOT, "package.json");
    const parsed = JSON.parse(fs2.readFileSync(pkgPath, "utf8"));
    return typeof parsed.version === "string" && parsed.version.trim() ? parsed.version.trim() : "1.0.0";
  } catch {
    return "1.0.0";
  }
}
function sanitizeRemoteUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const u = new URL(trimmed);
      u.username = "";
      u.password = "";
      return u.toString();
    }
  } catch {
  }
  return trimmed.replace(/\/\/[^@/]+@/, "//");
}
function parseGitHubOwnerRepo(rawUrl) {
  const clean = rawUrl.trim();
  if (!clean) return null;
  const httpsMatch = clean.match(/^https:\/\/github\.com\/([^/\s]+)\/([^/\s?#]+?)(?:\.git)?\/?$/i);
  const sshMatch = clean.match(/^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  const match = httpsMatch || sshMatch;
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  if (!SAFE_OWNER_REPO_RE.test(owner) || !SAFE_OWNER_REPO_RE.test(repo)) return null;
  return { owner, repo };
}
function isPlaceholderRepoUrl(rawUrl) {
  const clean = rawUrl.trim().toLowerCase();
  if (!clean) return true;
  return clean.includes("github.com/organisasi/") || clean.includes("github.com/username/") || clean.includes("github.com:organisasi/") || clean.includes("github.com:username/") || clean.includes("/nama-repo");
}
function safeBranch(raw, fallback = "main") {
  const b = (raw || "").trim();
  if (!b || !SAFE_BRANCH_RE.test(b) || b.startsWith("-") || b.includes("..")) {
    return fallback;
  }
  return b;
}
async function runCmd(bin, args, timeoutMs = 12e4) {
  const result = await execFileAsync(bin, args, {
    cwd: APP_ROOT,
    timeout: timeoutMs,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0"
    }
  });
  return {
    stdout: String(result.stdout || "").trim(),
    stderr: String(result.stderr || "").trim()
  };
}
async function isInsideGitRepo() {
  if (!fs2.existsSync(path2.resolve(APP_ROOT, ".git"))) return false;
  try {
    const { stdout } = await runCmd("git", ["rev-parse", "--is-inside-work-tree"], 5e3);
    return stdout === "true";
  } catch {
    return false;
  }
}
async function fetchGitHubBranchInfo(owner, repo, branch) {
  const url = new URL(`https://api.github.com/repos/${owner}/${repo}/commits`);
  url.searchParams.set("sha", branch);
  url.searchParams.set("per_page", "8");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12e3);
  try {
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "SIMSAR-SMKN1Geger-Updater"
    };
    const token = process.env.GITHUB_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) {
      if (resp.status === 404) {
        throw new Error(
          "Repositori atau branch tidak ditemukan di GitHub. Pastikan URL repositori dan nama branch benar (misalnya main atau master). Jika repositori bersifat privat, tambahkan GITHUB_TOKEN di file .env server atau gunakan git clone di server internal."
        );
      }
      if (resp.status === 403 || resp.status === 429) {
        throw new Error("Batas permintaan GitHub API tercapai sementara. Coba lagi beberapa menit.");
      }
      throw new Error(`GitHub API mengembalikan status ${resp.status}.`);
    }
    const data = await resp.json();
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("Belum ada riwayat commit pada branch tersebut di GitHub.");
    }
    const commits = data.slice(0, 8).map((c) => ({
      hash: String(c.sha || "").slice(0, 7),
      message: String(c.commit?.message || "").split("\n")[0].slice(0, 140),
      author: String(c.commit?.author?.name || "-").slice(0, 60),
      date: String(c.commit?.author?.date || "")
    }));
    return {
      sha: commits[0].hash,
      message: commits[0].message,
      author: commits[0].author,
      date: commits[0].date,
      commits
    };
  } finally {
    clearTimeout(timer);
  }
}
async function checkForUpdates(hintRepoUrl, hintBranch) {
  const appVersion = readAppVersion();
  const isProduction = process.env.NODE_ENV === "production";
  const envRepo = process.env.GITHUB_REPO_URL?.trim();
  const envBranch = process.env.GITHUB_BRANCH?.trim();
  const gitOk = await isInsideGitRepo();
  if (gitOk) {
    let remoteUrl = "";
    try {
      const { stdout } = await runCmd("git", ["remote", "get-url", "origin"], 5e3);
      remoteUrl = stdout;
    } catch {
      remoteUrl = "";
    }
    let currentBranch = "main";
    try {
      const { stdout } = await runCmd("git", ["rev-parse", "--abbrev-ref", "HEAD"], 5e3);
      currentBranch = safeBranch(envBranch || stdout, "main");
    } catch {
      currentBranch = safeBranch(envBranch || hintBranch, "main");
    }
    const headInfo = await runCmd("git", ["log", "-1", "--format=%h%x1f%s%x1f%cI"], 5e3);
    const [currentCommit = "", currentMessage = "", currentDate = ""] = headInfo.stdout.split("");
    const statusOut = await runCmd("git", ["status", "--porcelain", "--untracked-files=no"], 5e3);
    const dirtyFiles = statusOut.stdout ? statusOut.stdout.split("\n").map((line) => line.trim()).filter(Boolean) : [];
    if (!remoteUrl) {
      return {
        appVersion,
        isGitRepo: true,
        repoDisplay: "(remote origin belum diatur)",
        branch: currentBranch,
        currentCommit: currentCommit || null,
        currentMessage: currentMessage || null,
        currentDate: currentDate || null,
        latestCommit: null,
        latestMessage: null,
        latestDate: null,
        behindCount: 0,
        aheadCount: 0,
        hasUpdate: false,
        dirtyFiles,
        canAutoUpdate: false,
        isProduction,
        source: "local-git",
        commits: [],
        notice: 'Repositori lokal terdeteksi, tetapi remote "origin" GitHub belum dihubungkan.'
      };
    }
    await runCmd("git", ["fetch", "origin", currentBranch, "--quiet"], 3e4);
    const counts = await runCmd(
      "git",
      ["rev-list", "--left-right", "--count", `HEAD...origin/${currentBranch}`],
      5e3
    );
    const [aheadStr = "0", behindStr = "0"] = counts.stdout.split(/\s+/);
    const aheadCount = Number.parseInt(aheadStr, 10) || 0;
    const behindCount = Number.parseInt(behindStr, 10) || 0;
    const latestInfo = await runCmd(
      "git",
      ["log", "-1", `origin/${currentBranch}`, "--format=%h%x1f%s%x1f%cI"],
      5e3
    );
    const [latestCommit = "", latestMessage = "", latestDate = ""] = latestInfo.stdout.split("");
    let commits = [];
    if (behindCount > 0) {
      const logOut = await runCmd(
        "git",
        ["log", "-n", "10", `HEAD..origin/${currentBranch}`, "--format=%h%x1f%s%x1f%an%x1f%cI"],
        5e3
      );
      commits = logOut.stdout ? logOut.stdout.split("\n").filter(Boolean).map((line) => {
        const [hash = "", message = "", author = "", date = ""] = line.split("");
        return { hash, message, author, date };
      }) : [];
    }
    return {
      appVersion,
      isGitRepo: true,
      repoDisplay: sanitizeRemoteUrl(remoteUrl),
      branch: currentBranch,
      currentCommit: currentCommit || null,
      currentMessage: currentMessage || null,
      currentDate: currentDate || null,
      latestCommit: latestCommit || null,
      latestMessage: latestMessage || null,
      latestDate: latestDate || null,
      behindCount,
      aheadCount,
      hasUpdate: behindCount > 0,
      dirtyFiles,
      canAutoUpdate: behindCount > 0 && dirtyFiles.length === 0,
      isProduction,
      source: "local-git",
      commits,
      notice: dirtyFiles.length > 0 ? `Terdapat ${dirtyFiles.length} file lokal yang diubah manual. Rapikan terlebih dahulu sebelum menjalankan update otomatis.` : behindCount > 0 ? `Tersedia ${behindCount} pembaruan baru dari GitHub.` : "Aplikasi sudah berada pada versi terbaru sesuai repositori GitHub."
    };
  }
  const targetUrl = envRepo || (hintRepoUrl || "").trim();
  const targetBranch = safeBranch(envBranch || hintBranch, "main");
  const parsedRepo = isPlaceholderRepoUrl(targetUrl) ? null : parseGitHubOwnerRepo(targetUrl);
  if (!parsedRepo) {
    return {
      appVersion,
      isGitRepo: false,
      repoDisplay: "",
      branch: targetBranch,
      currentCommit: null,
      currentMessage: null,
      currentDate: null,
      latestCommit: null,
      latestMessage: null,
      latestDate: null,
      behindCount: 0,
      aheadCount: 0,
      hasUpdate: false,
      dirtyFiles: [],
      canAutoUpdate: false,
      isProduction,
      source: "unavailable",
      commits: [],
      notice: "Masukkan URL repositori GitHub asli Anda (contoh: https://github.com/akun-anda/nama-repo.git) lalu klik Cek Pembaruan. Untuk tombol Update Langsung 1-klik, jalankan aplikasi dari hasil git clone di server internal sekolah."
    };
  }
  const gh = await fetchGitHubBranchInfo(parsedRepo.owner, parsedRepo.repo, targetBranch);
  return {
    appVersion,
    isGitRepo: false,
    repoDisplay: `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}`,
    branch: targetBranch,
    currentCommit: null,
    currentMessage: null,
    currentDate: null,
    latestCommit: gh.sha,
    latestMessage: gh.message,
    latestDate: gh.date,
    behindCount: 0,
    aheadCount: 0,
    hasUpdate: false,
    dirtyFiles: [],
    canAutoUpdate: false,
    isProduction,
    source: "github-api",
    commits: gh.commits,
    notice: "Commit terbaru berhasil dibaca dari GitHub API (mode baca). Untuk mengaktifkan tombol Update Langsung 1-klik, jalankan aplikasi dari hasil git clone pada server internal sekolah."
  };
}
function backupDatabaseBeforeUpdate() {
  try {
    const dbFile = path2.resolve(DATA_DIR, "simsar-store.json");
    if (!fs2.existsSync(dbFile)) return null;
    const backupDir = path2.resolve(DATA_DIR, "backups");
    if (!fs2.existsSync(backupDir)) fs2.mkdirSync(backupDir, { recursive: true });
    const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
    const backupName = `pre-update-${stamp}.json`;
    const backupPath = path2.resolve(backupDir, backupName);
    if (!backupPath.startsWith(backupDir + path2.sep)) return null;
    fs2.copyFileSync(dbFile, backupPath);
    return backupName;
  } catch {
    return null;
  }
}
async function applyGitHubUpdate() {
  if (updateInProgress) {
    throw new Error("Proses pembaruan sedang berjalan. Mohon tunggu hingga selesai.");
  }
  const gitOk = await isInsideGitRepo();
  if (!gitOk) {
    throw new Error(
      "Update otomatis langsung hanya tersedia pada server yang dijalankan dari hasil git clone. Gunakan perintah git pull atau skrip update-simsar.sh di server internal sekolah."
    );
  }
  updateInProgress = true;
  const steps = [];
  let backupFile = null;
  const execStep = async (step, fn) => {
    const started = Date.now();
    try {
      const output = await fn();
      steps.push({
        step,
        ok: true,
        durationMs: Date.now() - started,
        output: output.slice(0, 1200)
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      steps.push({
        step,
        ok: false,
        durationMs: Date.now() - started,
        output: msg.slice(0, 1200)
      });
      return false;
    }
  };
  try {
    const envBranch = process.env.GITHUB_BRANCH?.trim();
    const { stdout: rawBranch } = await runCmd("git", ["rev-parse", "--abbrev-ref", "HEAD"], 5e3);
    const branch = safeBranch(envBranch || rawBranch, "main");
    const { stdout: previousCommit } = await runCmd("git", ["rev-parse", "--short", "HEAD"], 5e3);
    const statusOut = await runCmd("git", ["status", "--porcelain", "--untracked-files=no"], 5e3);
    if (statusOut.stdout.trim().length > 0) {
      throw new Error(
        "Terdapat perubahan lokal pada file aplikasi yang belum di-commit. Batalkan atau commit perubahan terlebih dahulu."
      );
    }
    await execStep("Cadangkan database lokal", async () => {
      backupFile = backupDatabaseBeforeUpdate();
      return backupFile ? `Cadangan tersimpan: ${backupFile}` : "Belum ada file database lokal.";
    });
    const pullOk = await execStep(`Ambil pembaruan (git pull origin ${branch})`, async () => {
      await runCmd("git", ["fetch", "origin", branch, "--quiet"], 45e3);
      const { stdout, stderr } = await runCmd("git", ["pull", "--ff-only", "origin", branch], 6e4);
      return [stdout, stderr].filter(Boolean).join("\n") || "Sudah versi terbaru.";
    });
    if (!pullOk) {
      return {
        ok: false,
        previousCommit,
        newCommit: previousCommit,
        backupFile,
        restartScheduled: false,
        steps,
        message: "Gagal menarik pembaruan dari GitHub. Kode lama tetap aman berjalan."
      };
    }
    const installOk = await execStep("Pasang dependensi (npm)", async () => {
      const hasLock = fs2.existsSync(path2.resolve(APP_ROOT, "package-lock.json"));
      const args = hasLock ? ["ci", "--no-audit", "--no-fund"] : ["install", "--no-audit", "--no-fund"];
      const { stdout, stderr } = await runCmd("npm", args, 18e4);
      return [stdout, stderr].filter(Boolean).join("\n").slice(-900) || "Dependensi terpasang.";
    });
    if (!installOk) {
      return {
        ok: false,
        previousCommit,
        newCommit: previousCommit,
        backupFile,
        restartScheduled: false,
        steps,
        message: "Gagal memasang dependensi npm. Periksa koneksi internet server atau log."
      };
    }
    const buildOk = await execStep("Build aplikasi produksi (npm run build)", async () => {
      const { stdout, stderr } = await runCmd("npm", ["run", "build"], 18e4);
      return [stdout, stderr].filter(Boolean).join("\n").slice(-900) || "Build produksi selesai.";
    });
    if (!buildOk) {
      return {
        ok: false,
        previousCommit,
        newCommit: previousCommit,
        backupFile,
        restartScheduled: false,
        steps,
        message: "Build aplikasi gagal. Periksa log error sebelum me-restart layanan."
      };
    }
    const { stdout: newCommit } = await runCmd("git", ["rev-parse", "--short", "HEAD"], 5e3);
    const restartScheduled = process.env.NODE_ENV === "production";
    return {
      ok: true,
      previousCommit,
      newCommit,
      backupFile,
      restartScheduled,
      steps,
      message: restartScheduled ? `Pembaruan selesai (${previousCommit} -> ${newCommit}). Layanan akan restart otomatis dalam 1\u20132 detik.` : `Pembaruan & build selesai (${previousCommit} -> ${newCommit}).`
    };
  } finally {
    updateInProgress = false;
  }
}

// server.ts
var app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "6mb" }));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});
function nowIso3() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function todayDate3() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function zodErrorMessage(err) {
  return err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
}
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Sesi tidak valid. Silakan masuk terlebih dahulu." });
    return;
  }
  const token = header.slice("Bearer ".length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: "Sesi telah berakhir. Silakan masuk kembali." });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub && u.active);
  if (!user) {
    res.status(401).json({ error: "Akun tidak ditemukan atau sudah dinonaktifkan." });
    return;
  }
  req.authUser = user;
  next();
}
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.authUser) {
      res.status(401).json({ error: "Silakan masuk terlebih dahulu." });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: "Anda tidak memiliki hak akses untuk tindakan ini." });
      return;
    }
    next();
  };
}
app.get("/api/auth/status", (_req, res) => {
  const db = getDb();
  const hasAdmin = db.users.some((u) => u.role === "admin" && u.active);
  const envPasscode = getEnvAdminPassword();
  res.json({
    needsBootstrap: !hasAdmin && !envPasscode,
    envPasscodeConfigured: Boolean(envPasscode)
  });
});
var bootstrapSchema = z3.object({
  name: z3.string().trim().min(2).max(120),
  email: z3.string().trim().email().max(180),
  password: z3.string().min(8).max(128)
});
app.post("/api/auth/bootstrap", (req, res) => {
  const db = getDb();
  const hasAdmin = db.users.some((u) => u.role === "admin");
  if (hasAdmin || getEnvAdminPassword()) {
    res.status(409).json({ error: "Akun administrator sudah dikonfigurasi." });
    return;
  }
  const parsed = bootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const ts = nowIso3();
  const admin = {
    id: nextId(db, "users"),
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    password_hash: hashPassword(parsed.data.password),
    role: "admin",
    active: true,
    created_at: ts,
    updated_at: ts
  };
  db.users.push(admin);
  persistDb(db);
  const token = signSessionToken(admin);
  res.status(201).json({ token, user: sanitizeUser(admin) });
});
var loginSchema = z3.object({
  email: z3.string().trim().email().max(180),
  password: z3.string().min(1).max(128)
});
app.post("/api/auth/login", (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Email dan kata sandi wajib diisi dengan benar." });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const envAdminPass = getEnvAdminPassword();
  let user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user && envAdminPass && !db.users.some((u) => u.role === "admin")) {
    const providedBuf = Buffer.from(parsed.data.password, "utf8");
    const envBuf = Buffer.from(envAdminPass, "utf8");
    if (providedBuf.length === envBuf.length && crypto2.timingSafeEqual(providedBuf, envBuf)) {
      const ts = nowIso3();
      user = {
        id: nextId(db, "users"),
        name: "Administrator SIMSAR",
        email,
        password_hash: hashPassword(envAdminPass),
        role: "admin",
        active: true,
        created_at: ts,
        updated_at: ts
      };
      db.users.push(user);
      persistDb(db);
    }
  }
  if (!user || !user.active) {
    res.status(401).json({ error: "Email atau kata sandi tidak sesuai." });
    return;
  }
  let passwordOk = verifyPassword(parsed.data.password, user.password_hash);
  if (!passwordOk && user.role === "admin" && envAdminPass) {
    const providedBuf = Buffer.from(parsed.data.password, "utf8");
    const envBuf = Buffer.from(envAdminPass, "utf8");
    passwordOk = providedBuf.length === envBuf.length && crypto2.timingSafeEqual(providedBuf, envBuf);
  }
  if (!passwordOk) {
    res.status(401).json({ error: "Email atau kata sandi tidak sesuai." });
    return;
  }
  const token = signSessionToken(user);
  res.json({ token, user: sanitizeUser(user) });
});
app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.authUser) });
});
app.get("/api/bootstrap", requireAuth, (req, res) => {
  const db = getDb();
  res.json(buildSnapshot(db, req.authUser.role));
});
app.get("/api/uploads/:filename", (req, res) => {
  const rawName = req.params.filename || "";
  if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
    res.status(400).end();
    return;
  }
  const resolved = path3.resolve(UPLOAD_DIR, rawName);
  if (!resolved.startsWith(UPLOAD_DIR + path3.sep) || !fs3.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.sendFile(resolved);
});
var inventarisCreateSchema = z3.object({
  nama_barang: z3.string().trim().min(2).max(250),
  kategori_id: z3.number().int().positive(),
  merk: z3.string().trim().max(120).optional().default(""),
  tipe_model: z3.string().trim().max(250).optional().default(""),
  nomor_seri: z3.string().trim().max(150).optional().default(""),
  jumlah: z3.number().int().min(1).max(1e4),
  jumlah_baik: z3.number().int().min(0).max(1e4).optional(),
  jumlah_rusak_ringan: z3.number().int().min(0).max(1e4).optional().default(0),
  jumlah_rusak_berat: z3.number().int().min(0).max(1e4).optional().default(0),
  ruangan_id: z3.number().int().positive(),
  penanggung_jawab: z3.string().trim().max(150).optional().default(""),
  tahun_perolehan: z3.number().int().min(1980).max(2100),
  tanggal_perolehan: z3.string().trim().max(20).optional().default(""),
  sumber_dana_id: z3.number().int().positive().nullable().optional().default(null),
  nilai_perolehan: z3.number().min(0).max(999999999999).optional().default(0),
  kepemilikan_id: z3.number().int().positive().nullable().optional().default(null),
  status_fisik: z3.enum(["Ada", "Hilang"]).optional().default("Ada"),
  status_inventaris: z3.enum(["Aktif", "Tidak Aktif", "Dihapuskan"]).optional().default("Aktif"),
  mode_pelacakan: z3.enum(["unit", "kolektif"]).optional().default("unit"),
  keterangan: z3.string().trim().max(2e3).optional().default("")
});
app.post("/api/inventaris", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const parsed = inventarisCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  if (!db.kategori.some((k) => k.id === d.kategori_id)) {
    res.status(400).json({ error: "Kategori tidak ditemukan." });
    return;
  }
  if (!db.ruangan.some((r) => r.id === d.ruangan_id)) {
    res.status(400).json({ error: "Ruangan tidak ditemukan." });
    return;
  }
  const room = db.ruangan.find((r) => r.id === d.ruangan_id);
  const counts = adjustConditionCounts(
    {},
    d.jumlah,
    d.jumlah_baik ?? d.jumlah - d.jumlah_rusak_ringan - d.jumlah_rusak_berat,
    d.jumlah_rusak_ringan,
    d.jumlah_rusak_berat
  );
  const ts = nowIso3();
  const item = {
    id: nextId(db, "inventaris"),
    kode_inventaris: nextKodeInventaris(db, d.tahun_perolehan),
    nama_barang: d.nama_barang,
    kategori_id: d.kategori_id,
    merk: d.merk,
    tipe_model: d.tipe_model,
    nomor_seri: d.nomor_seri,
    jumlah: d.jumlah,
    jumlah_baik: counts.jumlah_baik,
    jumlah_rusak_ringan: counts.jumlah_rusak_ringan,
    jumlah_rusak_berat: counts.jumlah_rusak_berat,
    ruangan_id: d.ruangan_id,
    penanggung_jawab: d.penanggung_jawab || room?.penanggung_jawab || "",
    tahun_perolehan: d.tahun_perolehan,
    tanggal_perolehan: d.tanggal_perolehan || todayDate3(),
    sumber_dana_id: d.sumber_dana_id,
    nilai_perolehan: d.nilai_perolehan,
    kepemilikan_id: d.kepemilikan_id,
    kondisi: counts.kondisi,
    status_fisik: d.status_fisik,
    status_inventaris: d.status_inventaris,
    mode_pelacakan: d.mode_pelacakan,
    tanggal_verifikasi: null,
    verified_by: null,
    keterangan: d.keterangan,
    created_by: req.authUser.id,
    created_at: ts,
    updated_at: ts
  };
  db.inventaris.unshift(item);
  if (item.mode_pelacakan === "unit") {
    generateUnitsForItem(db, item, item.jumlah);
  }
  db.inventaris_riwayat.unshift({
    id: nextId(db, "inventaris_riwayat"),
    inventaris_id: item.id,
    berita_acara_id: null,
    jenis_transaksi: "Pencatatan Awal",
    pj_lama: "-",
    pj_baru: item.penanggung_jawab || "-",
    ruangan_lama_id: null,
    ruangan_baru_id: item.ruangan_id,
    jumlah: item.jumlah,
    kondisi: item.kondisi,
    tanggal: todayDate3(),
    keterangan: "Penambahan data inventaris baru",
    created_by: req.authUser.id,
    created_at: ts
  });
  persistDb(db);
  res.status(201).json({ item, snapshot: buildSnapshot(db, req.authUser.role) });
});
app.post("/api/inventaris/scan-nota", requireAuth, requireRole("admin", "operator"), async (req, res) => {
  const schema = z3.object({
    dataUrl: z3.string().min(30).max(65e5)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "File gambar nota tidak valid." });
    return;
  }
  const match = parsed.data.dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: "Format foto nota harus PNG, JPEG, atau WEBP." });
    return;
  }
  const mimeRaw = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const mimeType = mimeRaw;
  const base64Data = match[2];
  const approxBytes = Math.floor(base64Data.length * 3 / 4);
  if (approxBytes > 4 * 1024 * 1024) {
    res.status(400).json({ error: "Ukuran foto nota maksimal 4 MB." });
    return;
  }
  try {
    const db = getDb();
    const result = await analyzeReceiptImage(mimeType, base64Data, db.kategori);
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memindai foto nota.";
    const isKeyErr = /API_KEY|GEMINI_API_KEY|PERMISSION_DENIED/i.test(msg);
    const isQuotaErr = /RESOURCE_EXHAUSTED|quota|429/i.test(msg);
    res.status(isQuotaErr ? 429 : isKeyErr ? 503 : 500).json({
      error: isQuotaErr ? "Kuota pemindaian AI sementara habis. Silakan coba beberapa saat lagi atau periksa billing API key di Settings > Secrets." : msg
    });
  }
});
app.put("/api/inventaris/:id", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = inventarisCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const item = db.inventaris.find((i) => i.id === id);
  if (!item) {
    res.status(404).json({ error: "Data inventaris tidak ditemukan." });
    return;
  }
  const d = parsed.data;
  const oldRoomId = item.ruangan_id;
  const oldPj = item.penanggung_jawab;
  const counts = adjustConditionCounts(
    item,
    d.jumlah,
    d.jumlah_baik ?? d.jumlah - d.jumlah_rusak_ringan - d.jumlah_rusak_berat,
    d.jumlah_rusak_ringan,
    d.jumlah_rusak_berat
  );
  item.nama_barang = d.nama_barang;
  item.kategori_id = d.kategori_id;
  item.merk = d.merk;
  item.tipe_model = d.tipe_model;
  item.nomor_seri = d.nomor_seri;
  item.jumlah = d.jumlah;
  item.jumlah_baik = counts.jumlah_baik;
  item.jumlah_rusak_ringan = counts.jumlah_rusak_ringan;
  item.jumlah_rusak_berat = counts.jumlah_rusak_berat;
  item.ruangan_id = d.ruangan_id;
  item.penanggung_jawab = d.penanggung_jawab;
  item.tahun_perolehan = d.tahun_perolehan;
  item.tanggal_perolehan = d.tanggal_perolehan || item.tanggal_perolehan;
  item.sumber_dana_id = d.sumber_dana_id;
  item.nilai_perolehan = d.nilai_perolehan;
  item.kepemilikan_id = d.kepemilikan_id;
  item.kondisi = counts.kondisi;
  item.status_fisik = d.status_fisik;
  item.status_inventaris = d.status_inventaris;
  item.mode_pelacakan = d.mode_pelacakan;
  item.keterangan = d.keterangan;
  item.updated_at = nowIso3();
  if (item.mode_pelacakan === "unit") {
    generateUnitsForItem(db, item, item.jumlah);
  }
  if (oldRoomId !== item.ruangan_id || oldPj !== item.penanggung_jawab) {
    db.inventaris_riwayat.unshift({
      id: nextId(db, "inventaris_riwayat"),
      inventaris_id: item.id,
      berita_acara_id: null,
      jenis_transaksi: "Pembaruan Lokasi/PJ",
      pj_lama: oldPj || "-",
      pj_baru: item.penanggung_jawab || "-",
      ruangan_lama_id: oldRoomId,
      ruangan_baru_id: item.ruangan_id,
      jumlah: item.jumlah,
      kondisi: item.kondisi,
      tanggal: todayDate3(),
      keterangan: "Perubahan langsung melalui form edit inventaris",
      created_by: req.authUser.id,
      created_at: nowIso3()
    });
  }
  persistDb(db);
  res.json({ item, snapshot: buildSnapshot(db, req.authUser.role) });
});
app.delete("/api/inventaris/:id", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const idx = db.inventaris.findIndex((i) => i.id === id);
  if (idx === -1) {
    res.status(404).json({ error: "Data inventaris tidak ditemukan." });
    return;
  }
  const hasBastRef = db.berita_acara_detail.some((d) => d.inventaris_id === id);
  if (hasBastRef) {
    res.status(409).json({
      error: "Barang sudah tercantum pada Berita Acara. Ubah status menjadi Dihapuskan jika tidak lagi digunakan."
    });
    return;
  }
  db.inventaris.splice(idx, 1);
  db.inventaris_unit = db.inventaris_unit.filter((u) => u.inventaris_id !== id);
  db.inventaris_verifikasi = db.inventaris_verifikasi.filter((v) => v.inventaris_id !== id);
  db.inventaris_foto = db.inventaris_foto.filter((f) => f.inventaris_id !== id);
  db.inventaris_riwayat = db.inventaris_riwayat.filter((r) => r.inventaris_id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.post(
  "/api/inventaris/:id/generate-barcodes",
  requireAuth,
  requireRole("admin", "operator"),
  (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const item = db.inventaris.find((i) => i.id === id);
    if (!item) {
      res.status(404).json({ error: "Data inventaris tidak ditemukan." });
      return;
    }
    item.mode_pelacakan = "unit";
    const created = generateUnitsForItem(db, item, item.jumlah);
    persistDb(db);
    res.json({ createdCount: created.length, snapshot: buildSnapshot(db, req.authUser.role) });
  }
);
var unitPatchSchema = z3.object({
  nomor_seri: z3.string().trim().max(150).optional(),
  kondisi: z3.enum(["Baik", "Rusak Ringan", "Rusak Berat"]).optional(),
  status_fisik: z3.enum(["Ada", "Hilang"]).optional(),
  catatan: z3.string().trim().max(500).optional(),
  verifyNow: z3.boolean().optional()
});
app.patch("/api/units/:id", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = unitPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const unit = db.inventaris_unit.find((u) => u.id === id);
  if (!unit) {
    res.status(404).json({ error: "Unit barcode tidak ditemukan." });
    return;
  }
  const d = parsed.data;
  if (d.nomor_seri !== void 0) unit.nomor_seri = d.nomor_seri;
  if (d.kondisi !== void 0) unit.kondisi = d.kondisi;
  if (d.status_fisik !== void 0) unit.status_fisik = d.status_fisik;
  if (d.catatan !== void 0) unit.catatan = d.catatan;
  if (d.verifyNow) {
    unit.tanggal_verifikasi = todayDate3();
    unit.verified_by = req.authUser.id;
    db.inventaris_verifikasi.unshift({
      id: nextId(db, "inventaris_verifikasi"),
      inventaris_id: unit.inventaris_id,
      unit_id: unit.id,
      tanggal: todayDate3(),
      kondisi: unit.kondisi,
      status_fisik: unit.status_fisik,
      ruangan_id: unit.ruangan_id,
      catatan: d.catatan || `Verifikasi scan barcode ${unit.kode_barcode}`,
      verified_by: req.authUser.id,
      created_at: nowIso3()
    });
  }
  unit.updated_at = nowIso3();
  const parent = db.inventaris.find((i) => i.id === unit.inventaris_id);
  if (parent) {
    const units = db.inventaris_unit.filter((u) => u.inventaris_id === parent.id);
    if (units.length === parent.jumlah) {
      const baik = units.filter((u) => u.kondisi === "Baik").length;
      const rr = units.filter((u) => u.kondisi === "Rusak Ringan").length;
      const rb = units.filter((u) => u.kondisi === "Rusak Berat").length;
      parent.jumlah_baik = baik;
      parent.jumlah_rusak_ringan = rr;
      parent.jumlah_rusak_berat = rb;
      parent.kondisi = computeKondisi(rr, rb);
      if (units.every((u) => Boolean(u.tanggal_verifikasi))) {
        parent.tanggal_verifikasi = todayDate3();
        parent.verified_by = req.authUser.id;
      }
      parent.updated_at = nowIso3();
    }
  }
  persistDb(db);
  res.json({ unit, snapshot: buildSnapshot(db, req.authUser.role) });
});
var fotoUploadSchema = z3.object({
  jenis: z3.enum(["utama", "serial", "kerusakan"]),
  keterangan: z3.string().trim().max(200).optional().default(""),
  dataUrl: z3.string().min(30).max(5e6)
});
app.post("/api/inventaris/:id/foto", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = fotoUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const item = db.inventaris.find((i) => i.id === id);
  if (!item) {
    res.status(404).json({ error: "Data inventaris tidak ditemukan." });
    return;
  }
  const match = parsed.data.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: "Format gambar harus PNG, JPEG, atau WEBP." });
    return;
  }
  const ext = match[1] === "jpeg" ? "jpg" : match[1];
  const buf = Buffer.from(match[2], "base64");
  if (buf.length > 3 * 1024 * 1024) {
    res.status(400).json({ error: "Ukuran foto maksimal 3 MB." });
    return;
  }
  const filename = `${crypto2.randomUUID()}.${ext}`;
  const fullPath = path3.resolve(UPLOAD_DIR, filename);
  if (!fullPath.startsWith(UPLOAD_DIR + path3.sep)) {
    res.status(400).json({ error: "Lokasi penyimpanan tidak valid." });
    return;
  }
  fs3.writeFileSync(fullPath, buf);
  const foto = {
    id: nextId(db, "inventaris_foto"),
    inventaris_id: id,
    file_path: `/api/uploads/${filename}`,
    jenis: parsed.data.jenis,
    keterangan: parsed.data.keterangan,
    uploaded_by: req.authUser.id,
    created_at: nowIso3()
  };
  db.inventaris_foto.unshift(foto);
  persistDb(db);
  res.status(201).json({ foto, snapshot: buildSnapshot(db, req.authUser.role) });
});
app.delete("/api/foto/:id", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const idx = db.inventaris_foto.findIndex((f) => f.id === id);
  if (idx === -1) {
    res.status(404).json({ error: "Foto tidak ditemukan." });
    return;
  }
  const [removed] = db.inventaris_foto.splice(idx, 1);
  const fname = path3.basename(removed.file_path);
  const resolved = path3.resolve(UPLOAD_DIR, fname);
  if (resolved.startsWith(UPLOAD_DIR + path3.sep) && fs3.existsSync(resolved)) {
    fs3.rmSync(resolved, { force: true });
  }
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
var verifySchema = z3.object({
  ids: z3.array(z3.number().int().positive()).min(1).max(200),
  kondisi: z3.enum(["Baik", "Rusak Ringan", "Rusak Berat"]).optional(),
  status_fisik: z3.enum(["Ada", "Hilang"]).optional(),
  ruangan_id: z3.number().int().positive().optional(),
  catatan: z3.string().trim().max(500).optional().default("")
});
app.post("/api/verifikasi", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const tgl = todayDate3();
  const ts = nowIso3();
  let count = 0;
  for (const id of d.ids) {
    const item = db.inventaris.find((i) => i.id === id);
    if (!item) continue;
    const kondisi = d.kondisi ?? item.kondisi;
    const statusFisik = d.status_fisik ?? item.status_fisik;
    const ruanganId = d.ruangan_id ?? item.ruangan_id;
    item.kondisi = kondisi;
    item.status_fisik = statusFisik;
    item.ruangan_id = ruanganId;
    item.tanggal_verifikasi = tgl;
    item.verified_by = req.authUser.id;
    item.updated_at = ts;
    if (d.ids.length === 1 && d.kondisi) {
      item.jumlah_baik = d.kondisi === "Baik" ? item.jumlah : 0;
      item.jumlah_rusak_ringan = d.kondisi === "Rusak Ringan" ? item.jumlah : 0;
      item.jumlah_rusak_berat = d.kondisi === "Rusak Berat" ? item.jumlah : 0;
    }
    db.inventaris_verifikasi.unshift({
      id: nextId(db, "inventaris_verifikasi"),
      inventaris_id: item.id,
      unit_id: null,
      tanggal: tgl,
      kondisi,
      status_fisik: statusFisik,
      ruangan_id: ruanganId,
      catatan: d.catatan || (d.ids.length > 1 ? "Verifikasi massal terverifikasi fisik" : "Terverifikasi fisik"),
      verified_by: req.authUser.id,
      created_at: ts
    });
    count += 1;
  }
  persistDb(db);
  res.json({ verifiedCount: count, snapshot: buildSnapshot(db, req.authUser.role) });
});
var bastCreateSchema = z3.object({
  tanggal: z3.string().trim().min(8).max(20),
  jenis_serah_terima: z3.enum([
    "Inventaris Baru",
    "Alih Penanggung Jawab",
    "Pengembalian",
    "Perpindahan Lokasi"
  ]),
  pihak_pertama_nama: z3.string().trim().min(2).max(150),
  pihak_pertama_jabatan: z3.string().trim().min(2).max(150),
  pihak_kedua_nama: z3.string().trim().min(2).max(150),
  pihak_kedua_jabatan: z3.string().trim().min(2).max(150),
  ruangan_asal_id: z3.number().int().positive().nullable().optional().default(null),
  ruangan_tujuan_id: z3.number().int().positive().nullable().optional().default(null),
  keterangan: z3.string().trim().max(1e3).optional().default(""),
  items: z3.array(
    z3.object({
      inventaris_id: z3.number().int().positive(),
      jumlah: z3.number().int().min(1).max(1e4),
      kondisi: z3.enum(["Baik", "Rusak Ringan", "Rusak Berat"]),
      keterangan: z3.string().trim().max(255).optional().default("")
    })
  ).min(1).max(100)
});
app.post("/api/serah-terima", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const parsed = bastCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const year = d.tanggal.slice(0, 4);
  const seq = db.berita_acara.length + 1;
  const nomorBa = `BAST/${String(seq).padStart(3, "0")}/SARPRAS/${year}`;
  const ts = nowIso3();
  const ba = {
    id: nextId(db, "berita_acara"),
    nomor_ba: nomorBa,
    tanggal: d.tanggal,
    jenis_serah_terima: d.jenis_serah_terima,
    pihak_pertama_nama: d.pihak_pertama_nama,
    pihak_pertama_jabatan: d.pihak_pertama_jabatan,
    pihak_kedua_nama: d.pihak_kedua_nama,
    pihak_kedua_jabatan: d.pihak_kedua_jabatan,
    ruangan_asal_id: d.ruangan_asal_id,
    ruangan_tujuan_id: d.ruangan_tujuan_id,
    status: "Draft",
    keterangan: d.keterangan,
    created_by: req.authUser.id,
    created_at: ts,
    updated_at: ts
  };
  db.berita_acara.unshift(ba);
  for (const row of d.items) {
    db.berita_acara_detail.push({
      id: nextId(db, "berita_acara_detail"),
      berita_acara_id: ba.id,
      inventaris_id: row.inventaris_id,
      jumlah: row.jumlah,
      kondisi: row.kondisi,
      keterangan: row.keterangan,
      created_at: ts
    });
  }
  persistDb(db);
  res.status(201).json({ beritaAcara: ba, snapshot: buildSnapshot(db, req.authUser.role) });
});
app.post("/api/serah-terima/:id/sahkan", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const ba = db.berita_acara.find((b) => b.id === id);
  if (!ba) {
    res.status(404).json({ error: "Berita acara tidak ditemukan." });
    return;
  }
  if (ba.status === "Disahkan") {
    res.status(409).json({ error: "Berita acara ini sudah disahkan sebelumnya." });
    return;
  }
  const details = db.berita_acara_detail.filter((d) => d.berita_acara_id === ba.id);
  if (details.length === 0) {
    res.status(400).json({ error: "Berita acara belum memiliki daftar barang." });
    return;
  }
  for (const detail of details) {
    const item = db.inventaris.find((i) => i.id === detail.inventaris_id);
    if (!item || item.status_inventaris !== "Aktif") {
      res.status(400).json({ error: "Salah satu barang tidak aktif atau tidak ditemukan." });
      return;
    }
    if (item.status_fisik !== "Ada") {
      res.status(400).json({ error: `Barang "${item.nama_barang}" berstatus Hilang sehingga tidak bisa diserahterimakan.` });
      return;
    }
    if (detail.jumlah > item.jumlah) {
      res.status(400).json({ error: `Jumlah serah terima "${item.nama_barang}" melebihi stok (${item.jumlah}).` });
      return;
    }
  }
  const ts = nowIso3();
  for (const detail of details) {
    const item = db.inventaris.find((i) => i.id === detail.inventaris_id);
    const oldRoom = item.ruangan_id;
    const oldPj = item.penanggung_jawab;
    const targetRoom = ba.ruangan_tujuan_id ?? item.ruangan_id;
    const targetPj = ba.pihak_kedua_nama;
    if (detail.jumlah === item.jumlah) {
      item.ruangan_id = targetRoom;
      item.penanggung_jawab = targetPj;
      item.updated_at = ts;
      db.inventaris_unit.filter((u) => u.inventaris_id === item.id).forEach((u) => {
        u.ruangan_id = targetRoom;
        u.penanggung_jawab = targetPj;
        u.updated_at = ts;
      });
      db.inventaris_riwayat.unshift({
        id: nextId(db, "inventaris_riwayat"),
        inventaris_id: item.id,
        berita_acara_id: ba.id,
        jenis_transaksi: ba.jenis_serah_terima,
        pj_lama: oldPj || "-",
        pj_baru: targetPj,
        ruangan_lama_id: oldRoom,
        ruangan_baru_id: targetRoom,
        jumlah: detail.jumlah,
        kondisi: detail.kondisi,
        tanggal: ba.tanggal,
        keterangan: ba.nomor_ba,
        created_by: req.authUser.id,
        created_at: ts
      });
    } else {
      const unitValue = item.jumlah > 0 ? item.nilai_perolehan / item.jumlah : 0;
      const movedValue = Math.round(unitValue * detail.jumlah);
      item.jumlah -= detail.jumlah;
      item.nilai_perolehan = Math.max(0, Math.round(item.nilai_perolehan - movedValue));
      if (detail.kondisi === "Rusak Berat" && item.jumlah_rusak_berat >= detail.jumlah) {
        item.jumlah_rusak_berat -= detail.jumlah;
      } else if (detail.kondisi === "Rusak Ringan" && item.jumlah_rusak_ringan >= detail.jumlah) {
        item.jumlah_rusak_ringan -= detail.jumlah;
      } else {
        item.jumlah_baik = Math.max(0, item.jumlah - item.jumlah_rusak_ringan - item.jumlah_rusak_berat);
      }
      item.kondisi = computeKondisi(item.jumlah_rusak_ringan, item.jumlah_rusak_berat);
      item.updated_at = ts;
      const splitItem = {
        ...item,
        id: nextId(db, "inventaris"),
        kode_inventaris: nextKodeInventaris(db, item.tahun_perolehan),
        jumlah: detail.jumlah,
        jumlah_baik: detail.kondisi === "Baik" ? detail.jumlah : 0,
        jumlah_rusak_ringan: detail.kondisi === "Rusak Ringan" ? detail.jumlah : 0,
        jumlah_rusak_berat: detail.kondisi === "Rusak Berat" ? detail.jumlah : 0,
        kondisi: detail.kondisi,
        nilai_perolehan: movedValue,
        ruangan_id: targetRoom,
        penanggung_jawab: targetPj,
        keterangan: `Pemindahan sebagian dari ${item.kode_inventaris} (${ba.nomor_ba})`,
        created_by: req.authUser.id,
        created_at: ts,
        updated_at: ts
      };
      db.inventaris.unshift(splitItem);
      const movableUnits = db.inventaris_unit.filter((u) => u.inventaris_id === item.id).slice(0, detail.jumlah);
      for (const u of movableUnits) {
        u.inventaris_id = splitItem.id;
        u.ruangan_id = targetRoom;
        u.penanggung_jawab = targetPj;
        u.updated_at = ts;
      }
      db.inventaris_riwayat.unshift({
        id: nextId(db, "inventaris_riwayat"),
        inventaris_id: splitItem.id,
        berita_acara_id: ba.id,
        jenis_transaksi: `${ba.jenis_serah_terima} (Sebagian)`,
        pj_lama: oldPj || "-",
        pj_baru: targetPj,
        ruangan_lama_id: oldRoom,
        ruangan_baru_id: targetRoom,
        jumlah: detail.jumlah,
        kondisi: detail.kondisi,
        tanggal: ba.tanggal,
        keterangan: `Pecahan dari ${item.kode_inventaris} via ${ba.nomor_ba}`,
        created_by: req.authUser.id,
        created_at: ts
      });
    }
  }
  ba.status = "Disahkan";
  ba.updated_at = ts;
  persistDb(db);
  res.json({ beritaAcara: ba, snapshot: buildSnapshot(db, req.authUser.role) });
});
app.delete("/api/serah-terima/:id", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const ba = db.berita_acara.find((b) => b.id === id);
  if (!ba) {
    res.status(404).json({ error: "Berita acara tidak ditemukan." });
    return;
  }
  if (ba.status === "Disahkan") {
    res.status(409).json({ error: "Berita acara yang sudah disahkan tidak dapat dihapus." });
    return;
  }
  db.berita_acara = db.berita_acara.filter((b) => b.id !== id);
  db.berita_acara_detail = db.berita_acara_detail.filter((d) => d.berita_acara_id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
var ruanganSchema = z3.object({
  kode_ruangan: z3.string().trim().min(1).max(40),
  nama_ruangan: z3.string().trim().min(2).max(150),
  gedung: z3.string().trim().max(100).optional().default(""),
  unit: z3.string().trim().max(100).optional().default(""),
  penanggung_jawab: z3.string().trim().max(150).optional().default(""),
  keterangan: z3.string().trim().max(500).optional().default(""),
  aktif: z3.boolean().optional().default(true)
});
app.post("/api/master/ruangan", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const parsed = ruanganSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const kode = parsed.data.kode_ruangan.toUpperCase();
  if (db.ruangan.some((r) => r.kode_ruangan.toUpperCase() === kode)) {
    res.status(409).json({ error: "Kode ruangan sudah digunakan." });
    return;
  }
  const ts = nowIso3();
  db.ruangan.push({
    id: nextId(db, "ruangan"),
    ...parsed.data,
    kode_ruangan: kode,
    created_at: ts,
    updated_at: ts
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.put("/api/master/ruangan/:id", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = ruanganSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.ruangan.find((r) => r.id === id);
  if (!target) {
    res.status(404).json({ error: "Ruangan tidak ditemukan." });
    return;
  }
  Object.assign(target, parsed.data, {
    kode_ruangan: parsed.data.kode_ruangan.toUpperCase(),
    updated_at: nowIso3()
  });
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.delete("/api/master/ruangan/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  if (db.inventaris.some((i) => i.ruangan_id === id)) {
    res.status(409).json({ error: "Ruangan tidak dapat dihapus karena masih digunakan oleh barang inventaris." });
    return;
  }
  db.ruangan = db.ruangan.filter((r) => r.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
var kategoriSchema = z3.object({
  kode_kategori: z3.string().trim().min(1).max(40),
  nama_kategori: z3.string().trim().min(2).max(150),
  keterangan: z3.string().trim().max(500).optional().default(""),
  aktif: z3.boolean().optional().default(true)
});
app.post("/api/master/kategori", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const parsed = kategoriSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const kode = parsed.data.kode_kategori.toUpperCase();
  if (db.kategori.some((k) => k.kode_kategori.toUpperCase() === kode)) {
    res.status(409).json({ error: "Kode kategori sudah digunakan." });
    return;
  }
  const ts = nowIso3();
  db.kategori.push({
    id: nextId(db, "kategori"),
    ...parsed.data,
    kode_kategori: kode,
    created_at: ts,
    updated_at: ts
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.put("/api/master/kategori/:id", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = kategoriSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.kategori.find((k) => k.id === id);
  if (!target) {
    res.status(404).json({ error: "Kategori tidak ditemukan." });
    return;
  }
  Object.assign(target, parsed.data, {
    kode_kategori: parsed.data.kode_kategori.toUpperCase(),
    updated_at: nowIso3()
  });
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.delete("/api/master/kategori/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  if (db.inventaris.some((i) => i.kategori_id === id)) {
    res.status(409).json({ error: "Kategori tidak dapat dihapus karena masih digunakan oleh barang inventaris." });
    return;
  }
  db.kategori = db.kategori.filter((k) => k.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
var sumberDanaSchema = z3.object({
  kode_sumber_dana: z3.string().trim().min(2).max(16),
  nama_sumber_dana: z3.string().trim().min(2).max(150),
  keterangan: z3.string().trim().max(500).optional().default(""),
  aktif: z3.boolean().optional().default(true)
});
app.post("/api/master/sumber-dana", requireAuth, requireRole("admin"), (req, res) => {
  const parsed = sumberDanaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const kode = parsed.data.kode_sumber_dana.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (db.sumber_dana.some((s) => s.kode_sumber_dana === kode)) {
    res.status(409).json({ error: "Kode sumber dana sudah digunakan." });
    return;
  }
  const ts = nowIso3();
  db.sumber_dana.push({
    id: nextId(db, "sumber_dana"),
    kode_sumber_dana: kode,
    nama_sumber_dana: parsed.data.nama_sumber_dana,
    keterangan: parsed.data.keterangan,
    aktif: parsed.data.aktif,
    created_at: ts,
    updated_at: ts
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.put("/api/master/sumber-dana/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = sumberDanaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.sumber_dana.find((s) => s.id === id);
  if (!target) {
    res.status(404).json({ error: "Sumber dana tidak ditemukan." });
    return;
  }
  target.kode_sumber_dana = parsed.data.kode_sumber_dana.toUpperCase().replace(/[^A-Z0-9]/g, "");
  target.nama_sumber_dana = parsed.data.nama_sumber_dana;
  target.keterangan = parsed.data.keterangan;
  target.aktif = parsed.data.aktif;
  target.updated_at = nowIso3();
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.delete("/api/master/sumber-dana/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.inventaris.forEach((i) => {
    if (i.sumber_dana_id === id) i.sumber_dana_id = null;
  });
  db.sumber_dana = db.sumber_dana.filter((s) => s.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
var kepemilikanSchema = z3.object({
  nama_kepemilikan: z3.string().trim().min(2).max(150),
  keterangan: z3.string().trim().max(500).optional().default(""),
  aktif: z3.boolean().optional().default(true)
});
app.post("/api/master/kepemilikan", requireAuth, requireRole("admin"), (req, res) => {
  const parsed = kepemilikanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const ts = nowIso3();
  db.kepemilikan.push({
    id: nextId(db, "kepemilikan"),
    ...parsed.data,
    created_at: ts,
    updated_at: ts
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.put("/api/master/kepemilikan/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = kepemilikanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.kepemilikan.find((k) => k.id === id);
  if (!target) {
    res.status(404).json({ error: "Kepemilikan tidak ditemukan." });
    return;
  }
  Object.assign(target, parsed.data, { updated_at: nowIso3() });
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.delete("/api/master/kepemilikan/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.inventaris.forEach((i) => {
    if (i.kepemilikan_id === id) i.kepemilikan_id = null;
  });
  db.kepemilikan = db.kepemilikan.filter((k) => k.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
var userCreateSchema = z3.object({
  name: z3.string().trim().min(2).max(120),
  email: z3.string().trim().email().max(180),
  password: z3.string().min(8).max(128),
  role: z3.enum(["admin", "operator", "pimpinan"])
});
app.post("/api/admin/users", requireAuth, requireRole("admin"), (req, res) => {
  const parsed = userCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: "Email sudah terdaftar." });
    return;
  }
  const ts = nowIso3();
  db.users.push({
    id: nextId(db, "users"),
    name: parsed.data.name,
    email,
    password_hash: hashPassword(parsed.data.password),
    role: parsed.data.role,
    active: true,
    created_at: ts,
    updated_at: ts
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
var userUpdateSchema = z3.object({
  name: z3.string().trim().min(2).max(120).optional(),
  role: z3.enum(["admin", "operator", "pimpinan"]).optional(),
  active: z3.boolean().optional(),
  password: z3.string().min(8).max(128).optional()
});
app.patch("/api/admin/users/:id", requireAuth, requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const parsed = userUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    res.status(404).json({ error: "Pengguna tidak ditemukan." });
    return;
  }
  if (id === req.authUser.id && parsed.data.active === false) {
    res.status(400).json({ error: "Anda tidak dapat menonaktifkan akun sendiri." });
    return;
  }
  if (parsed.data.name !== void 0) user.name = parsed.data.name;
  if (parsed.data.role !== void 0) user.role = parsed.data.role;
  if (parsed.data.active !== void 0) user.active = parsed.data.active;
  if (parsed.data.password) user.password_hash = hashPassword(parsed.data.password);
  user.updated_at = nowIso3();
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser.role) });
});
app.post("/api/admin/load-sample", requireAuth, requireRole("admin"), (req, res) => {
  const db = getDb();
  const count = loadSampleData(db, req.authUser.id);
  persistDb(db);
  res.json({ createdCount: count, snapshot: buildSnapshot(db, req.authUser.role) });
});
app.get("/api/admin/schema.sql", requireAuth, requireRole("admin"), (_req, res) => {
  res.setHeader("Content-Type", "application/sql; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="simsar-smkn1geger-mariadb.sql"');
  res.send(MARIADB_SCHEMA_SQL);
});
app.get("/api/admin/backup", requireAuth, requireRole("admin"), (_req, res) => {
  const db = getDb();
  const safeBackup = {
    ...db,
    users: db.users.map(sanitizeUser)
  };
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="simsar-backup-${todayDate3()}.json"`
  );
  res.send(JSON.stringify(safeBackup, null, 2));
});
var resetSchema = z3.object({
  confirmPhrase: z3.string().trim()
});
app.post("/api/admin/reset-data", requireAuth, requireRole("admin"), (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.confirmPhrase !== "HAPUS DATA UJI") {
    res.status(400).json({ error: 'Ketik persis "HAPUS DATA UJI" untuk konfirmasi reset.' });
    return;
  }
  const db = getDb();
  const summary = resetTransactionalData(db);
  persistDb(db);
  res.json({ summary, snapshot: buildSnapshot(db, req.authUser.role) });
});
app.get("/api/admin/system/update-status", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const repoUrl = typeof req.query.repoUrl === "string" ? req.query.repoUrl.slice(0, 200) : void 0;
    const branch = typeof req.query.branch === "string" ? req.query.branch.slice(0, 80) : void 0;
    const status = await checkForUpdates(repoUrl, branch);
    res.json(status);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memeriksa pembaruan dari GitHub.";
    res.status(400).json({ error: message });
  }
});
var applyUpdateSchema = z3.object({
  confirmPhrase: z3.string().trim()
});
app.post("/api/admin/system/apply-update", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = applyUpdateSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.confirmPhrase !== "UPDATE SIMSAR") {
    res.status(400).json({ error: 'Ketik persis "UPDATE SIMSAR" untuk konfirmasi pembaruan server.' });
    return;
  }
  try {
    const result = await applyGitHubUpdate();
    res.json(result);
    if (result.ok && result.restartScheduled) {
      setTimeout(() => {
        console.log("Restarting SIMSAR server after successful GitHub update...");
        process.exit(0);
      }, 800);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menjalankan pembaruan dari GitHub.";
    const status = message.includes("sedang berjalan") ? 409 : 400;
    res.status(status).json({ error: message });
  }
});
app.get("/api/admin/next-barcode-preview", requireAuth, requireRole("admin", "operator"), (req, res) => {
  const kode = String(req.query.kode || "BOS").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "BOS";
  const tahun = Math.min(2100, Math.max(1980, Number(req.query.tahun) || (/* @__PURE__ */ new Date()).getFullYear()));
  const db = getDb();
  const key = `${kode}-${tahun}`;
  const seq = db.barcode_sequences.find((s) => s.key === key);
  const nextNum = (seq?.last_number || 0) + 1;
  res.json({
    preview: `${kode}-${tahun}-INV-${String(nextNum).padStart(5, "0")}`,
    key,
    lastNumber: seq?.last_number || 0
  });
});
function canImportTarget(role, target) {
  if (role === "admin") return true;
  if (role === "operator") {
    return target === "ruangan" || target === "kategori" || target === "inventaris";
  }
  return false;
}
var importRequestSchema = z3.object({
  filename: z3.string().trim().min(1).max(200),
  dataUrl: z3.string().min(10).max(5e6),
  duplicateMode: z3.enum(["skip", "update"]).optional().default("skip")
});
app.get("/api/import/template/:target", requireAuth, async (req, res) => {
  const rawTarget = String(req.params.target || "");
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: "Target template tidak valid." });
    return;
  }
  if (!canImportTarget(req.authUser.role, rawTarget)) {
    res.status(403).json({ error: "Anda tidak memiliki hak akses untuk mengunduh template ini." });
    return;
  }
  try {
    const db = getDb();
    const { filename, buffer } = await buildTemplateBuffer(db, rawTarget);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error("Template generation error:", err);
    res.status(500).json({ error: "Gagal membuat template Excel." });
  }
});
app.get("/api/export/:target.xlsx", requireAuth, async (req, res) => {
  const rawTarget = String(req.params.target || "");
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: "Target ekspor tidak valid." });
    return;
  }
  try {
    const db = getDb();
    const { filename, buffer } = await buildExportBuffer(db, rawTarget);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error("Export generation error:", err);
    res.status(500).json({ error: "Gagal membuat file ekspor Excel." });
  }
});
app.post("/api/import/:target/preview", requireAuth, async (req, res) => {
  const rawTarget = String(req.params.target || "");
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: "Target import tidak valid." });
    return;
  }
  if (!canImportTarget(req.authUser.role, rawTarget)) {
    res.status(403).json({ error: "Anda tidak memiliki hak akses untuk mengimpor data ini." });
    return;
  }
  const parsed = importRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  try {
    const db = getDb();
    const result = await previewImportFile(
      db,
      rawTarget,
      parsed.data.filename,
      parsed.data.dataUrl,
      parsed.data.duplicateMode
    );
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal membaca file Excel/CSV.";
    res.status(400).json({ error: message });
  }
});
app.post("/api/import/:target/commit", requireAuth, async (req, res) => {
  const rawTarget = String(req.params.target || "");
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: "Target import tidak valid." });
    return;
  }
  if (!canImportTarget(req.authUser.role, rawTarget)) {
    res.status(403).json({ error: "Anda tidak memiliki hak akses untuk mengimpor data ini." });
    return;
  }
  const parsed = importRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  try {
    const db = getDb();
    const summary = await commitImportFile(
      db,
      rawTarget,
      parsed.data.filename,
      parsed.data.dataUrl,
      parsed.data.duplicateMode,
      req.authUser.id
    );
    if (summary.created > 0 || summary.updated > 0) {
      persistDb(db);
    }
    res.json({
      summary,
      snapshot: buildSnapshot(db, req.authUser.role)
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memproses import file Excel/CSV.";
    res.status(400).json({ error: message });
  }
});
var PORT = Number(process.env.PORT) || 3e3;
async function startServer() {
  getDb();
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "Endpoint tidak ditemukan." });
        return;
      }
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SIMSAR SMKN 1 Geger server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start SIMSAR server:", err);
  process.exit(1);
});
