import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  getEnvAdminPassword,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import {
  UPLOAD_DIR,
  adjustConditionCounts,
  buildSnapshot,
  generateUnitsForItem,
  getDb,
  loadSampleData,
  nextBarcode,
  nextId,
  nextKodeInventaris,
  persistDb,
  resetTransactionalData,
  sanitizeUser,
  type StoredUser,
} from './server/db.ts';
import { MARIADB_SCHEMA_SQL } from './server/schema-sql.ts';
import { analyzeReceiptImage } from './server/gemini.ts';
import {
  buildExportBuffer,
  buildTemplateBuffer,
  commitImportFile,
  isValidImportTarget,
  previewImportFile,
  type DuplicateMode,
  type ImportTarget,
} from './server/importer.ts';
import { applyGitHubUpdate, checkForUpdates } from './server/updater.ts';
import {
  deleteBackupFile,
  listBackups,
  resolveSafeBackupPath,
  restoreFromBackupFile,
  restoreFromPayload,
} from './server/backups.ts';
import type { Inventaris, UserRole } from './src/types/simsar.ts';
import { computeKondisi, DEFAULT_SCHOOL_PROFILE, formatNomorBa } from './src/types/simsar.ts';

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

// Baseline security headers (avoid X-Frame-Options so iframe preview works)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

function nowIso(): string {
  return new Date().toISOString();
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function zodErrorMessage(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak valid. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir. Silakan masuk kembali.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub && u.active);
  if (!user) {
    res.status(401).json({ error: 'Akun tidak ditemukan atau sudah dinonaktifkan.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
}

// ---------- AUTH ROUTES ----------

app.get('/api/auth/status', (_req, res) => {
  const db = getDb();
  const hasAdmin = db.users.some((u) => u.role === 'admin' && u.active);
  const envPasscode = getEnvAdminPassword();
  res.json({
    needsBootstrap: !hasAdmin && !envPasscode,
    envPasscodeConfigured: Boolean(envPasscode),
  });
});

const bootstrapSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
});

app.post('/api/auth/bootstrap', (req, res) => {
  const db = getDb();
  const hasAdmin = db.users.some((u) => u.role === 'admin');
  if (hasAdmin || getEnvAdminPassword()) {
    res.status(409).json({ error: 'Akun administrator sudah dikonfigurasi.' });
    return;
  }
  const parsed = bootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const ts = nowIso();
  const admin: StoredUser = {
    id: nextId(db, 'users'),
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    password_hash: hashPassword(parsed.data.password),
    role: 'admin',
    active: true,
    created_at: ts,
    updated_at: ts,
  };
  db.users.push(admin);
  persistDb(db);
  const token = signSessionToken(admin);
  res.status(201).json({ token, user: sanitizeUser(admin) });
});

const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email dan kata sandi wajib diisi dengan benar.' });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const envAdminPass = getEnvAdminPassword();

  let user = db.users.find((u) => u.email.toLowerCase() === email);

  // If ADMIN_INITIAL_PASSWORD is set and no admin exists yet, allow initial login to claim admin
  if (!user && envAdminPass && !db.users.some((u) => u.role === 'admin')) {
    const providedBuf = Buffer.from(parsed.data.password, 'utf8');
    const envBuf = Buffer.from(envAdminPass, 'utf8');
    if (providedBuf.length === envBuf.length && crypto.timingSafeEqual(providedBuf, envBuf)) {
      const ts = nowIso();
      user = {
        id: nextId(db, 'users'),
        name: 'Administrator SIMSAR',
        email,
        password_hash: hashPassword(envAdminPass),
        role: 'admin',
        active: true,
        created_at: ts,
        updated_at: ts,
      };
      db.users.push(user);
      persistDb(db);
    }
  }

  if (!user || !user.active) {
    res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
    return;
  }

  // Env passcode overrides saved admin password if configured
  let passwordOk = verifyPassword(parsed.data.password, user.password_hash);
  if (!passwordOk && user.role === 'admin' && envAdminPass) {
    const providedBuf = Buffer.from(parsed.data.password, 'utf8');
    const envBuf = Buffer.from(envAdminPass, 'utf8');
    passwordOk = providedBuf.length === envBuf.length && crypto.timingSafeEqual(providedBuf, envBuf);
  }

  if (!passwordOk) {
    res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
    return;
  }

  const token = signSessionToken(user);
  res.json({ token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: sanitizeUser(req.authUser!) });
});

// ---------- BOOTSTRAP SNAPSHOT ----------

app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  res.json(buildSnapshot(db, req.authUser!.role));
});

// ---------- SAFE UPLOAD SERVING ----------

app.get('/api/uploads/:filename', (req, res) => {
  const rawName = req.params.filename || '';
  if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
    res.status(400).end();
    return;
  }
  const resolved = path.resolve(UPLOAD_DIR, rawName);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.sendFile(resolved);
});

// ---------- INVENTARIS CRUD & BULK ----------

const inventarisCreateSchema = z.object({
  nama_barang: z.string().trim().min(2).max(250),
  kategori_id: z.number().int().positive(),
  merk: z.string().trim().max(120).optional().default(''),
  tipe_model: z.string().trim().max(250).optional().default(''),
  nomor_seri: z.string().trim().max(150).optional().default(''),
  jumlah: z.number().int().min(1).max(10000),
  jumlah_baik: z.number().int().min(0).max(10000).optional(),
  jumlah_rusak_ringan: z.number().int().min(0).max(10000).optional().default(0),
  jumlah_rusak_berat: z.number().int().min(0).max(10000).optional().default(0),
  ruangan_id: z.number().int().positive(),
  penanggung_jawab: z.string().trim().max(150).optional().default(''),
  tahun_perolehan: z.number().int().min(1980).max(2100),
  tanggal_perolehan: z.string().trim().max(20).optional().default(''),
  sumber_dana_id: z.number().int().positive().nullable().optional().default(null),
  nilai_perolehan: z.number().min(0).max(999_999_999_999).optional().default(0),
  kepemilikan_id: z.number().int().positive().nullable().optional().default(null),
  status_fisik: z.enum(['Ada', 'Hilang']).optional().default('Ada'),
  status_inventaris: z.enum(['Aktif', 'Tidak Aktif', 'Dihapuskan']).optional().default('Aktif'),
  mode_pelacakan: z.enum(['unit', 'kolektif']).optional().default('unit'),
  keterangan: z.string().trim().max(2000).optional().default(''),
});

app.post('/api/inventaris', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const parsed = inventarisCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  if (!db.kategori.some((k) => k.id === d.kategori_id)) {
    res.status(400).json({ error: 'Kategori tidak ditemukan.' });
    return;
  }
  if (!db.ruangan.some((r) => r.id === d.ruangan_id)) {
    res.status(400).json({ error: 'Ruangan tidak ditemukan.' });
    return;
  }
  const room = db.ruangan.find((r) => r.id === d.ruangan_id);
  const counts = adjustConditionCounts(
    {} as Inventaris,
    d.jumlah,
    d.jumlah_baik ?? d.jumlah - d.jumlah_rusak_ringan - d.jumlah_rusak_berat,
    d.jumlah_rusak_ringan,
    d.jumlah_rusak_berat
  );
  const ts = nowIso();
  const item: Inventaris = {
    id: nextId(db, 'inventaris'),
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
    penanggung_jawab: d.penanggung_jawab || room?.penanggung_jawab || '',
    tahun_perolehan: d.tahun_perolehan,
    tanggal_perolehan: d.tanggal_perolehan || todayDate(),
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
    created_by: req.authUser!.id,
    created_at: ts,
    updated_at: ts,
  };
  db.inventaris.unshift(item);

  if (item.mode_pelacakan === 'unit') {
    generateUnitsForItem(db, item, item.jumlah);
  }

  db.inventaris_riwayat.unshift({
    id: nextId(db, 'inventaris_riwayat'),
    inventaris_id: item.id,
    berita_acara_id: null,
    jenis_transaksi: 'Pencatatan Awal',
    pj_lama: '-',
    pj_baru: item.penanggung_jawab || '-',
    ruangan_lama_id: null,
    ruangan_baru_id: item.ruangan_id,
    jumlah: item.jumlah,
    kondisi: item.kondisi,
    tanggal: todayDate(),
    keterangan: 'Penambahan data inventaris baru',
    created_by: req.authUser!.id,
    created_at: ts,
  });

  persistDb(db);
  res.status(201).json({ item, snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.post('/api/inventaris/scan-nota', requireAuth, requireRole('admin', 'operator'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    dataUrl: z.string().min(30).max(9_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'File nota tidak valid atau melebihi batas 6 MB.' });
    return;
  }
  const match = parsed.data.dataUrl.match(
    /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    res.status(400).json({ error: 'Format file nota harus PNG, JPEG, WEBP, atau PDF.' });
    return;
  }
  const mimeRaw = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const mimeType = mimeRaw as 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  const base64Data = match[2];
  const padding = base64Data.endsWith('==') ? 2 : base64Data.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((base64Data.length * 3) / 4) - padding;
  if (decodedBytes > 6 * 1024 * 1024) {
    res.status(400).json({ error: 'Ukuran file nota maksimal 6 MB.' });
    return;
  }
  if (mimeType === 'application/pdf') {
    const header = Buffer.from(base64Data.slice(0, 16), 'base64').toString('ascii');
    if (!header.startsWith('%PDF-')) {
      res.status(400).json({ error: 'File PDF nota tidak valid atau rusak.' });
      return;
    }
  }

  try {
    const db = getDb();
    const result = await analyzeReceiptImage(mimeType, base64Data, db.kategori);
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memindai file nota.';
    const isKeyErr = /API_KEY|GEMINI_API_KEY|PERMISSION_DENIED/i.test(msg);
    const isQuotaErr = /RESOURCE_EXHAUSTED|quota|429/i.test(msg);
    res.status(isQuotaErr ? 429 : isKeyErr ? 503 : 500).json({
      error: isQuotaErr
        ? 'Kuota pemindaian AI sementara habis. Silakan coba beberapa saat lagi atau periksa kuota/billing GEMINI_API_KEY di server.'
        : msg,
    });
  }
});

app.put('/api/inventaris/:id', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = inventarisCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const item = db.inventaris.find((i) => i.id === id);
  if (!item) {
    res.status(404).json({ error: 'Data inventaris tidak ditemukan.' });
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
  item.updated_at = nowIso();

  if (item.mode_pelacakan === 'unit') {
    generateUnitsForItem(db, item, item.jumlah);
  }

  // Record audit entry when room or PJ changed
  if (oldRoomId !== item.ruangan_id || oldPj !== item.penanggung_jawab) {
    db.inventaris_riwayat.unshift({
      id: nextId(db, 'inventaris_riwayat'),
      inventaris_id: item.id,
      berita_acara_id: null,
      jenis_transaksi: 'Pembaruan Lokasi/PJ',
      pj_lama: oldPj || '-',
      pj_baru: item.penanggung_jawab || '-',
      ruangan_lama_id: oldRoomId,
      ruangan_baru_id: item.ruangan_id,
      jumlah: item.jumlah,
      kondisi: item.kondisi,
      tanggal: todayDate(),
      keterangan: 'Perubahan langsung melalui form edit inventaris',
      created_by: req.authUser!.id,
      created_at: nowIso(),
    });
  }

  persistDb(db);
  res.json({ item, snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.delete('/api/inventaris/:id', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const idx = db.inventaris.findIndex((i) => i.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Data inventaris tidak ditemukan.' });
    return;
  }
  const hasBastRef = db.berita_acara_detail.some((d) => d.inventaris_id === id);
  if (hasBastRef) {
    res.status(409).json({
      error: 'Barang sudah tercantum pada Berita Acara. Ubah status menjadi Dihapuskan jika tidak lagi digunakan.',
    });
    return;
  }
  db.inventaris.splice(idx, 1);
  // Note: barcode_sequences is intentionally NOT decremented so numbers are never reused.
  db.inventaris_unit = db.inventaris_unit.filter((u) => u.inventaris_id !== id);
  db.inventaris_verifikasi = db.inventaris_verifikasi.filter((v) => v.inventaris_id !== id);
  db.inventaris_foto = db.inventaris_foto.filter((f) => f.inventaris_id !== id);
  db.inventaris_riwayat = db.inventaris_riwayat.filter((r) => r.inventaris_id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

// Generate missing unit barcodes for an existing item
app.post(
  '/api/inventaris/:id/generate-barcodes',
  requireAuth,
  requireRole('admin', 'operator'),
  (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const item = db.inventaris.find((i) => i.id === id);
    if (!item) {
      res.status(404).json({ error: 'Data inventaris tidak ditemukan.' });
      return;
    }
    item.mode_pelacakan = 'unit';
    const created = generateUnitsForItem(db, item, item.jumlah);
    persistDb(db);
    res.json({ createdCount: created.length, snapshot: buildSnapshot(db, req.authUser!.role) });
  }
);

// Update a single physical unit (e.g., serial number, condition, note)
const unitPatchSchema = z.object({
  nomor_seri: z.string().trim().max(150).optional(),
  kondisi: z.enum(['Baik', 'Rusak Ringan', 'Rusak Berat']).optional(),
  status_fisik: z.enum(['Ada', 'Hilang']).optional(),
  catatan: z.string().trim().max(500).optional(),
  verifyNow: z.boolean().optional(),
});

app.patch('/api/units/:id', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = unitPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const unit = db.inventaris_unit.find((u) => u.id === id);
  if (!unit) {
    res.status(404).json({ error: 'Unit barcode tidak ditemukan.' });
    return;
  }
  const d = parsed.data;
  if (d.nomor_seri !== undefined) unit.nomor_seri = d.nomor_seri;
  if (d.kondisi !== undefined) unit.kondisi = d.kondisi;
  if (d.status_fisik !== undefined) unit.status_fisik = d.status_fisik;
  if (d.catatan !== undefined) unit.catatan = d.catatan;
  if (d.verifyNow) {
    unit.tanggal_verifikasi = todayDate();
    unit.verified_by = req.authUser!.id;
    db.inventaris_verifikasi.unshift({
      id: nextId(db, 'inventaris_verifikasi'),
      inventaris_id: unit.inventaris_id,
      unit_id: unit.id,
      tanggal: todayDate(),
      kondisi: unit.kondisi,
      status_fisik: unit.status_fisik,
      ruangan_id: unit.ruangan_id,
      catatan: d.catatan || `Verifikasi scan barcode ${unit.kode_barcode}`,
      verified_by: req.authUser!.id,
      created_at: nowIso(),
    });
  }
  unit.updated_at = nowIso();

  // Sync parent summary counts if all units exist
  const parent = db.inventaris.find((i) => i.id === unit.inventaris_id);
  if (parent) {
    const units = db.inventaris_unit.filter((u) => u.inventaris_id === parent.id);
    if (units.length === parent.jumlah) {
      const baik = units.filter((u) => u.kondisi === 'Baik').length;
      const rr = units.filter((u) => u.kondisi === 'Rusak Ringan').length;
      const rb = units.filter((u) => u.kondisi === 'Rusak Berat').length;
      parent.jumlah_baik = baik;
      parent.jumlah_rusak_ringan = rr;
      parent.jumlah_rusak_berat = rb;
      parent.kondisi = computeKondisi(rr, rb);
      if (units.every((u) => Boolean(u.tanggal_verifikasi))) {
        parent.tanggal_verifikasi = todayDate();
        parent.verified_by = req.authUser!.id;
      }
      parent.updated_at = nowIso();
    }
  }

  persistDb(db);
  res.json({ unit, snapshot: buildSnapshot(db, req.authUser!.role) });
});

// Upload photo (base64 validated with magic MIME & safe filename)
const fotoUploadSchema = z.object({
  jenis: z.enum(['utama', 'serial', 'kerusakan']),
  keterangan: z.string().trim().max(200).optional().default(''),
  dataUrl: z.string().min(30).max(5_000_000),
});

app.post('/api/inventaris/:id/foto', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = fotoUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const item = db.inventaris.find((i) => i.id === id);
  if (!item) {
    res.status(404).json({ error: 'Data inventaris tidak ditemukan.' });
    return;
  }
  const match = parsed.data.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Format gambar harus PNG, JPEG, atau WEBP.' });
    return;
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) {
    res.status(400).json({ error: 'Ukuran foto maksimal 3 MB.' });
    return;
  }
  const filename = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.resolve(UPLOAD_DIR, filename);
  if (!fullPath.startsWith(UPLOAD_DIR + path.sep)) {
    res.status(400).json({ error: 'Lokasi penyimpanan tidak valid.' });
    return;
  }
  fs.writeFileSync(fullPath, buf);
  const foto = {
    id: nextId(db, 'inventaris_foto'),
    inventaris_id: id,
    file_path: `/api/uploads/${filename}`,
    jenis: parsed.data.jenis,
    keterangan: parsed.data.keterangan,
    uploaded_by: req.authUser!.id,
    created_at: nowIso(),
  };
  db.inventaris_foto.unshift(foto);
  persistDb(db);
  res.status(201).json({ foto, snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.delete('/api/foto/:id', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const idx = db.inventaris_foto.findIndex((f) => f.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Foto tidak ditemukan.' });
    return;
  }
  const [removed] = db.inventaris_foto.splice(idx, 1);
  const fname = path.basename(removed.file_path);
  const resolved = path.resolve(UPLOAD_DIR, fname);
  if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
    fs.rmSync(resolved, { force: true });
  }
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

// ---------- VERIFIKASI (SINGLE & BATCH) ----------

const verifySchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(200),
  kondisi: z.enum(['Baik', 'Rusak Ringan', 'Rusak Berat']).optional(),
  status_fisik: z.enum(['Ada', 'Hilang']).optional(),
  ruangan_id: z.number().int().positive().optional(),
  catatan: z.string().trim().max(500).optional().default(''),
});

app.post('/api/verifikasi', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const tgl = todayDate();
  const ts = nowIso();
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
    item.verified_by = req.authUser!.id;
    item.updated_at = ts;

    // Single-item override sets condition bucket cleanly when explicitly selected
    if (d.ids.length === 1 && d.kondisi) {
      item.jumlah_baik = d.kondisi === 'Baik' ? item.jumlah : 0;
      item.jumlah_rusak_ringan = d.kondisi === 'Rusak Ringan' ? item.jumlah : 0;
      item.jumlah_rusak_berat = d.kondisi === 'Rusak Berat' ? item.jumlah : 0;
    }

    db.inventaris_verifikasi.unshift({
      id: nextId(db, 'inventaris_verifikasi'),
      inventaris_id: item.id,
      unit_id: null,
      tanggal: tgl,
      kondisi,
      status_fisik: statusFisik,
      ruangan_id: ruanganId,
      catatan: d.catatan || (d.ids.length > 1 ? 'Verifikasi massal terverifikasi fisik' : 'Terverifikasi fisik'),
      verified_by: req.authUser!.id,
      created_at: ts,
    });
    count += 1;
  }

  persistDb(db);
  res.json({ verifiedCount: count, snapshot: buildSnapshot(db, req.authUser!.role) });
});

// ---------- BERITA ACARA SERAH TERIMA (BAST) ----------

const bastCreateSchema = z.object({
  tanggal: z.string().trim().min(8).max(20),
  jenis_serah_terima: z.enum([
    'Inventaris Baru',
    'Alih Penanggung Jawab',
    'Pengembalian',
    'Perpindahan Lokasi',
  ]),
  pihak_pertama_nama: z.string().trim().min(2).max(150),
  pihak_pertama_jabatan: z.string().trim().min(2).max(150),
  pihak_kedua_nama: z.string().trim().min(2).max(150),
  pihak_kedua_jabatan: z.string().trim().min(2).max(150),
  ruangan_asal_id: z.number().int().positive().nullable().optional().default(null),
  ruangan_tujuan_id: z.number().int().positive().nullable().optional().default(null),
  keterangan: z.string().trim().max(1000).optional().default(''),
  items: z
    .array(
      z.object({
        inventaris_id: z.number().int().positive(),
        jumlah: z.number().int().min(1).max(10000),
        kondisi: z.enum(['Baik', 'Rusak Ringan', 'Rusak Berat']),
        keterangan: z.string().trim().max(255).optional().default(''),
      })
    )
    .min(1)
    .max(100),
});

app.post('/api/serah-terima', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const parsed = bastCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const year = d.tanggal.slice(0, 4);
  const seq = db.berita_acara.length + 1;
  const nomorBa = formatNomorBa(
    db.school_profile?.format_nomor_ba || DEFAULT_SCHOOL_PROFILE.format_nomor_ba,
    seq,
    year
  );
  const ts = nowIso();

  const ba = {
    id: nextId(db, 'berita_acara'),
    nomor_ba: nomorBa,
    tanggal: d.tanggal,
    jenis_serah_terima: d.jenis_serah_terima,
    pihak_pertama_nama: d.pihak_pertama_nama,
    pihak_pertama_jabatan: d.pihak_pertama_jabatan,
    pihak_kedua_nama: d.pihak_kedua_nama,
    pihak_kedua_jabatan: d.pihak_kedua_jabatan,
    ruangan_asal_id: d.ruangan_asal_id,
    ruangan_tujuan_id: d.ruangan_tujuan_id,
    status: 'Draft' as const,
    keterangan: d.keterangan,
    created_by: req.authUser!.id,
    created_at: ts,
    updated_at: ts,
  };
  db.berita_acara.unshift(ba);

  for (const row of d.items) {
    db.berita_acara_detail.push({
      id: nextId(db, 'berita_acara_detail'),
      berita_acara_id: ba.id,
      inventaris_id: row.inventaris_id,
      jumlah: row.jumlah,
      kondisi: row.kondisi,
      keterangan: row.keterangan,
      created_at: ts,
    });
  }

  persistDb(db);
  res.status(201).json({ beritaAcara: ba, snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.post('/api/serah-terima/:id/sahkan', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const ba = db.berita_acara.find((b) => b.id === id);
  if (!ba) {
    res.status(404).json({ error: 'Berita acara tidak ditemukan.' });
    return;
  }
  if (ba.status === 'Disahkan') {
    res.status(409).json({ error: 'Berita acara ini sudah disahkan sebelumnya.' });
    return;
  }
  const details = db.berita_acara_detail.filter((d) => d.berita_acara_id === ba.id);
  if (details.length === 0) {
    res.status(400).json({ error: 'Berita acara belum memiliki daftar barang.' });
    return;
  }

  // Validation pass before mutating (atomic semantics per PDF Section 11)
  for (const detail of details) {
    const item = db.inventaris.find((i) => i.id === detail.inventaris_id);
    if (!item || item.status_inventaris !== 'Aktif') {
      res.status(400).json({ error: 'Salah satu barang tidak aktif atau tidak ditemukan.' });
      return;
    }
    if (item.status_fisik !== 'Ada') {
      res.status(400).json({ error: `Barang "${item.nama_barang}" berstatus Hilang sehingga tidak bisa diserahterimakan.` });
      return;
    }
    if (detail.jumlah > item.jumlah) {
      res.status(400).json({ error: `Jumlah serah terima "${item.nama_barang}" melebihi stok (${item.jumlah}).` });
      return;
    }
  }

  const ts = nowIso();
  for (const detail of details) {
    const item = db.inventaris.find((i) => i.id === detail.inventaris_id)!;
    const oldRoom = item.ruangan_id;
    const oldPj = item.penanggung_jawab;
    const targetRoom = ba.ruangan_tujuan_id ?? item.ruangan_id;
    const targetPj = ba.pihak_kedua_nama;

    if (detail.jumlah === item.jumlah) {
      // Full transfer
      item.ruangan_id = targetRoom;
      item.penanggung_jawab = targetPj;
      item.updated_at = ts;
      db.inventaris_unit
        .filter((u) => u.inventaris_id === item.id)
        .forEach((u) => {
          u.ruangan_id = targetRoom;
          u.penanggung_jawab = targetPj;
          u.updated_at = ts;
        });
      db.inventaris_riwayat.unshift({
        id: nextId(db, 'inventaris_riwayat'),
        inventaris_id: item.id,
        berita_acara_id: ba.id,
        jenis_transaksi: ba.jenis_serah_terima,
        pj_lama: oldPj || '-',
        pj_baru: targetPj,
        ruangan_lama_id: oldRoom,
        ruangan_baru_id: targetRoom,
        jumlah: detail.jumlah,
        kondisi: detail.kondisi,
        tanggal: ba.tanggal,
        keterangan: ba.nomor_ba,
        created_by: req.authUser!.id,
        created_at: ts,
      });
    } else {
      // Partial transfer: reduce source, create split record at destination, reassign unit barcodes
      const unitValue = item.jumlah > 0 ? item.nilai_perolehan / item.jumlah : 0;
      const movedValue = Math.round(unitValue * detail.jumlah);
      item.jumlah -= detail.jumlah;
      item.nilai_perolehan = Math.max(0, Math.round(item.nilai_perolehan - movedValue));
      if (detail.kondisi === 'Rusak Berat' && item.jumlah_rusak_berat >= detail.jumlah) {
        item.jumlah_rusak_berat -= detail.jumlah;
      } else if (detail.kondisi === 'Rusak Ringan' && item.jumlah_rusak_ringan >= detail.jumlah) {
        item.jumlah_rusak_ringan -= detail.jumlah;
      } else {
        item.jumlah_baik = Math.max(0, item.jumlah - item.jumlah_rusak_ringan - item.jumlah_rusak_berat);
      }
      item.kondisi = computeKondisi(item.jumlah_rusak_ringan, item.jumlah_rusak_berat);
      item.updated_at = ts;

      const splitItem: Inventaris = {
        ...item,
        id: nextId(db, 'inventaris'),
        kode_inventaris: nextKodeInventaris(db, item.tahun_perolehan),
        jumlah: detail.jumlah,
        jumlah_baik: detail.kondisi === 'Baik' ? detail.jumlah : 0,
        jumlah_rusak_ringan: detail.kondisi === 'Rusak Ringan' ? detail.jumlah : 0,
        jumlah_rusak_berat: detail.kondisi === 'Rusak Berat' ? detail.jumlah : 0,
        kondisi: detail.kondisi,
        nilai_perolehan: movedValue,
        ruangan_id: targetRoom,
        penanggung_jawab: targetPj,
        keterangan: `Pemindahan sebagian dari ${item.kode_inventaris} (${ba.nomor_ba})`,
        created_by: req.authUser!.id,
        created_at: ts,
        updated_at: ts,
      };
      db.inventaris.unshift(splitItem);

      // Reassign physical barcode units to the new split record
      const movableUnits = db.inventaris_unit
        .filter((u) => u.inventaris_id === item.id)
        .slice(0, detail.jumlah);
      for (const u of movableUnits) {
        u.inventaris_id = splitItem.id;
        u.ruangan_id = targetRoom;
        u.penanggung_jawab = targetPj;
        u.updated_at = ts;
      }

      db.inventaris_riwayat.unshift({
        id: nextId(db, 'inventaris_riwayat'),
        inventaris_id: splitItem.id,
        berita_acara_id: ba.id,
        jenis_transaksi: `${ba.jenis_serah_terima} (Sebagian)`,
        pj_lama: oldPj || '-',
        pj_baru: targetPj,
        ruangan_lama_id: oldRoom,
        ruangan_baru_id: targetRoom,
        jumlah: detail.jumlah,
        kondisi: detail.kondisi,
        tanggal: ba.tanggal,
        keterangan: `Pecahan dari ${item.kode_inventaris} via ${ba.nomor_ba}`,
        created_by: req.authUser!.id,
        created_at: ts,
      });
    }
  }

  ba.status = 'Disahkan';
  ba.updated_at = ts;
  persistDb(db);
  res.json({ beritaAcara: ba, snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.delete('/api/serah-terima/:id', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const ba = db.berita_acara.find((b) => b.id === id);
  if (!ba) {
    res.status(404).json({ error: 'Berita acara tidak ditemukan.' });
    return;
  }
  if (ba.status === 'Disahkan') {
    res.status(409).json({ error: 'Berita acara yang sudah disahkan tidak dapat dihapus.' });
    return;
  }
  db.berita_acara = db.berita_acara.filter((b) => b.id !== id);
  db.berita_acara_detail = db.berita_acara_detail.filter((d) => d.berita_acara_id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

// ---------- MASTER DATA ROUTES ----------

const ruanganSchema = z.object({
  kode_ruangan: z.string().trim().min(1).max(40),
  nama_ruangan: z.string().trim().min(2).max(150),
  gedung: z.string().trim().max(100).optional().default(''),
  unit: z.string().trim().max(100).optional().default(''),
  penanggung_jawab: z.string().trim().max(150).optional().default(''),
  keterangan: z.string().trim().max(500).optional().default(''),
  aktif: z.boolean().optional().default(true),
});

app.post('/api/master/ruangan', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const parsed = ruanganSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const kode = parsed.data.kode_ruangan.toUpperCase();
  if (db.ruangan.some((r) => r.kode_ruangan.toUpperCase() === kode)) {
    res.status(409).json({ error: 'Kode ruangan sudah digunakan.' });
    return;
  }
  const ts = nowIso();
  db.ruangan.push({
    id: nextId(db, 'ruangan'),
    ...parsed.data,
    kode_ruangan: kode,
    created_at: ts,
    updated_at: ts,
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.put('/api/master/ruangan/:id', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = ruanganSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.ruangan.find((r) => r.id === id);
  if (!target) {
    res.status(404).json({ error: 'Ruangan tidak ditemukan.' });
    return;
  }
  Object.assign(target, parsed.data, {
    kode_ruangan: parsed.data.kode_ruangan.toUpperCase(),
    updated_at: nowIso(),
  });
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.delete('/api/master/ruangan/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  if (db.inventaris.some((i) => i.ruangan_id === id)) {
    res.status(409).json({ error: 'Ruangan tidak dapat dihapus karena masih digunakan oleh barang inventaris.' });
    return;
  }
  db.ruangan = db.ruangan.filter((r) => r.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

const kategoriSchema = z.object({
  kode_kategori: z.string().trim().min(1).max(40),
  nama_kategori: z.string().trim().min(2).max(150),
  keterangan: z.string().trim().max(500).optional().default(''),
  aktif: z.boolean().optional().default(true),
});

app.post('/api/master/kategori', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const parsed = kategoriSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const kode = parsed.data.kode_kategori.toUpperCase();
  if (db.kategori.some((k) => k.kode_kategori.toUpperCase() === kode)) {
    res.status(409).json({ error: 'Kode kategori sudah digunakan.' });
    return;
  }
  const ts = nowIso();
  db.kategori.push({
    id: nextId(db, 'kategori'),
    ...parsed.data,
    kode_kategori: kode,
    created_at: ts,
    updated_at: ts,
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.put('/api/master/kategori/:id', requireAuth, requireRole('admin', 'operator'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = kategoriSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.kategori.find((k) => k.id === id);
  if (!target) {
    res.status(404).json({ error: 'Kategori tidak ditemukan.' });
    return;
  }
  Object.assign(target, parsed.data, {
    kode_kategori: parsed.data.kode_kategori.toUpperCase(),
    updated_at: nowIso(),
  });
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.delete('/api/master/kategori/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  if (db.inventaris.some((i) => i.kategori_id === id)) {
    res.status(409).json({ error: 'Kategori tidak dapat dihapus karena masih digunakan oleh barang inventaris.' });
    return;
  }
  db.kategori = db.kategori.filter((k) => k.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

const sumberDanaSchema = z.object({
  kode_sumber_dana: z.string().trim().min(2).max(16),
  nama_sumber_dana: z.string().trim().min(2).max(150),
  keterangan: z.string().trim().max(500).optional().default(''),
  aktif: z.boolean().optional().default(true),
});

app.post('/api/master/sumber-dana', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = sumberDanaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const kode = parsed.data.kode_sumber_dana.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (db.sumber_dana.some((s) => s.kode_sumber_dana === kode)) {
    res.status(409).json({ error: 'Kode sumber dana sudah digunakan.' });
    return;
  }
  const ts = nowIso();
  db.sumber_dana.push({
    id: nextId(db, 'sumber_dana'),
    kode_sumber_dana: kode,
    nama_sumber_dana: parsed.data.nama_sumber_dana,
    keterangan: parsed.data.keterangan,
    aktif: parsed.data.aktif,
    created_at: ts,
    updated_at: ts,
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.put('/api/master/sumber-dana/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = sumberDanaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.sumber_dana.find((s) => s.id === id);
  if (!target) {
    res.status(404).json({ error: 'Sumber dana tidak ditemukan.' });
    return;
  }
  target.kode_sumber_dana = parsed.data.kode_sumber_dana.toUpperCase().replace(/[^A-Z0-9]/g, '');
  target.nama_sumber_dana = parsed.data.nama_sumber_dana;
  target.keterangan = parsed.data.keterangan;
  target.aktif = parsed.data.aktif;
  target.updated_at = nowIso();
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.delete('/api/master/sumber-dana/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.inventaris.forEach((i) => {
    if (i.sumber_dana_id === id) i.sumber_dana_id = null;
  });
  db.sumber_dana = db.sumber_dana.filter((s) => s.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

const kepemilikanSchema = z.object({
  nama_kepemilikan: z.string().trim().min(2).max(150),
  keterangan: z.string().trim().max(500).optional().default(''),
  aktif: z.boolean().optional().default(true),
});

app.post('/api/master/kepemilikan', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = kepemilikanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const ts = nowIso();
  db.kepemilikan.push({
    id: nextId(db, 'kepemilikan'),
    ...parsed.data,
    created_at: ts,
    updated_at: ts,
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.put('/api/master/kepemilikan/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = kepemilikanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const target = db.kepemilikan.find((k) => k.id === id);
  if (!target) {
    res.status(404).json({ error: 'Kepemilikan tidak ditemukan.' });
    return;
  }
  Object.assign(target, parsed.data, { updated_at: nowIso() });
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.delete('/api/master/kepemilikan/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.inventaris.forEach((i) => {
    if (i.kepemilikan_id === id) i.kepemilikan_id = null;
  });
  db.kepemilikan = db.kepemilikan.filter((k) => k.id !== id);
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

// ---------- USER MANAGEMENT (ADMIN ONLY) ----------

const userCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'operator', 'pimpinan']),
});

app.post('/api/admin/users', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = userCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'Email sudah terdaftar.' });
    return;
  }
  const ts = nowIso();
  db.users.push({
    id: nextId(db, 'users'),
    name: parsed.data.name,
    email,
    password_hash: hashPassword(parsed.data.password),
    role: parsed.data.role,
    active: true,
    created_at: ts,
    updated_at: ts,
  });
  persistDb(db);
  res.status(201).json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(['admin', 'operator', 'pimpinan']).optional(),
  active: z.boolean().optional(),
  password: z.string().min(8).max(128).optional(),
});

app.patch('/api/admin/users/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = userUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  if (id === req.authUser!.id && parsed.data.active === false) {
    res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun sendiri.' });
    return;
  }
  if (parsed.data.name !== undefined) user.name = parsed.data.name;
  if (parsed.data.role !== undefined) user.role = parsed.data.role;
  if (parsed.data.active !== undefined) user.active = parsed.data.active;
  if (parsed.data.password) user.password_hash = hashPassword(parsed.data.password);
  user.updated_at = nowIso();
  persistDb(db);
  res.json({ snapshot: buildSnapshot(db, req.authUser!.role) });
});

// ---------- ADMIN DEPLOYMENT, SAMPLE DATA, BACKUP & RESET ----------

app.post('/api/admin/load-sample', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const db = getDb();
  const count = loadSampleData(db, req.authUser!.id);
  persistDb(db);
  res.json({ createdCount: count, snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.get('/api/admin/schema.sql', requireAuth, requireRole('admin'), (_req, res) => {
  res.setHeader('Content-Type', 'application/sql; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="simsar-smkn1geger-mariadb.sql"');
  res.send(MARIADB_SCHEMA_SQL);
});

app.get('/api/admin/backup', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();
  const safeBackup = {
    ...db,
    users: db.users.map(sanitizeUser),
  };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="simsar-backup-${todayDate()}.json"`
  );
  res.send(JSON.stringify(safeBackup, null, 2));
});

app.get('/api/admin/backups', requireAuth, requireRole('admin'), (_req, res) => {
  try {
    res.json({ backups: listBackups() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca daftar cadangan.' });
  }
});

app.get('/api/admin/backups/:filename', requireAuth, requireRole('admin'), (req, res) => {
  const filename = String(req.params.filename || '');
  const target = resolveSafeBackupPath(filename);
  if (!target || !fs.existsSync(target)) {
    res.status(404).json({ error: 'File cadangan tidak ditemukan.' });
    return;
  }
  const safeName = path.basename(target);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  fs.createReadStream(target).pipe(res);
});

app.delete('/api/admin/backups/:filename', requireAuth, requireRole('admin'), (req, res) => {
  const filename = String(req.params.filename || '');
  const ok = deleteBackupFile(filename);
  if (!ok) {
    res.status(404).json({ error: 'File cadangan tidak ditemukan.' });
    return;
  }
  res.json({ ok: true, backups: listBackups() });
});

const restoreBackupSchema = z.object({
  filename: z.string().trim().min(3).max(160).optional(),
  backupData: z.unknown().optional(),
});

app.post('/api/admin/backups/restore', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = restoreBackupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  try {
    const result = parsed.data.filename
      ? restoreFromBackupFile(parsed.data.filename)
      : restoreFromPayload(parsed.data.backupData);
    const db = getDb();
    res.json({
      ...result,
      backups: listBackups(),
      snapshot: buildSnapshot(db, req.authUser!.role),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memulihkan cadangan.' });
  }
});

const schoolProfileSchema = z.object({
  instansi_baris_1: z.string().trim().min(1).max(120),
  instansi_baris_2: z.string().trim().max(120).default(''),
  nama_sekolah: z.string().trim().min(2).max(120),
  alamat: z.string().trim().max(220).default(''),
  kontak: z.string().trim().max(240).default(''),
  kota_dokumen: z.string().trim().max(80).default('Geger'),
  kepala_sekolah_nama: z.string().trim().max(120).default(''),
  kepala_sekolah_nip: z.string().trim().max(60).default(''),
  waka_sarpras_nama: z.string().trim().max(120).default(''),
  waka_sarpras_nip: z.string().trim().max(60).default(''),
  pengurus_barang_nama: z.string().trim().max(120).default(''),
  pengurus_barang_nip: z.string().trim().max(60).default(''),
  format_nomor_ba: z.string().trim().min(3).max(80).default(DEFAULT_SCHOOL_PROFILE.format_nomor_ba),
  catatan_kaki_dir: z.string().trim().max(400).default(DEFAULT_SCHOOL_PROFILE.catatan_kaki_dir),
});

app.put('/api/admin/school-profile', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = schoolProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: zodErrorMessage(parsed.error) });
    return;
  }
  const db = getDb();
  db.school_profile = { ...parsed.data };
  persistDb(db);
  res.json({
    school_profile: db.school_profile,
    snapshot: buildSnapshot(db, req.authUser!.role),
  });
});

const resetSchema = z.object({
  confirmPhrase: z.string().trim(),
});

app.post('/api/admin/reset-data', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.confirmPhrase !== 'HAPUS DATA UJI') {
    res.status(400).json({ error: 'Ketik persis "HAPUS DATA UJI" untuk konfirmasi reset.' });
    return;
  }
  const db = getDb();
  const summary = resetTransactionalData(db);
  persistDb(db);
  res.json({ summary, snapshot: buildSnapshot(db, req.authUser!.role) });
});

app.get('/api/admin/system/update-status', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const repoUrl = typeof req.query.repoUrl === 'string' ? req.query.repoUrl.slice(0, 200) : undefined;
    const branch = typeof req.query.branch === 'string' ? req.query.branch.slice(0, 80) : undefined;
    const status = await checkForUpdates(repoUrl, branch);
    res.json(status);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal memeriksa pembaruan dari GitHub.';
    res.status(400).json({ error: message });
  }
});

const applyUpdateSchema = z.object({
  confirmPhrase: z.string().trim().optional(),
  confirmed: z.boolean().optional(),
});

app.post('/api/admin/system/apply-update', requireAuth, requireRole('admin'), async (req, res) => {
  const parsed = applyUpdateSchema.safeParse(req.body ?? {});
  const isConfirmed =
    parsed.success && (parsed.data.confirmed === true || parsed.data.confirmPhrase === 'UPDATE SIMSAR');
  if (!isConfirmed) {
    res.status(400).json({ error: 'Konfirmasi pembaruan tidak valid.' });
    return;
  }
  try {
    const result = await applyGitHubUpdate();
    res.json(result);
    if (result.ok && result.restartScheduled) {
      setTimeout(() => {
        console.log('Restarting SIMSAR server after successful GitHub update...');
        process.exit(0);
      }, 800);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal menjalankan pembaruan dari GitHub.';
    const status = message.includes('sedang berjalan') ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

// Keep nextBarcode exported/used cleanly for barcode test preview if needed
app.get('/api/admin/next-barcode-preview', requireAuth, requireRole('admin', 'operator'), (req, res) => {
  const kode = String(req.query.kode || 'BOS').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'BOS';
  const tahun = Math.min(2100, Math.max(1980, Number(req.query.tahun) || new Date().getFullYear()));
  const db = getDb();
  const key = `${kode}-${tahun}`;
  const seq = db.barcode_sequences.find((s) => s.key === key);
  const nextNum = (seq?.last_number || 0) + 1;
  res.json({
    preview: `${kode}-${tahun}-INV-${String(nextNum).padStart(5, '0')}`,
    key,
    lastNumber: seq?.last_number || 0,
  });
});

// ---------- EXCEL TEMPLATE, EXPORT & BULK IMPORT ----------

function canImportTarget(role: UserRole, target: ImportTarget): boolean {
  if (role === 'admin') return true;
  if (role === 'operator') {
    return target === 'ruangan' || target === 'kategori' || target === 'inventaris';
  }
  return false;
}

const importRequestSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  dataUrl: z.string().min(10).max(5_000_000),
  duplicateMode: z.enum(['skip', 'update']).optional().default('skip'),
});

app.get('/api/import/template/:target', requireAuth, async (req: AuthedRequest, res) => {
  const rawTarget = String(req.params.target || '');
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: 'Target template tidak valid.' });
    return;
  }
  if (!canImportTarget(req.authUser!.role, rawTarget)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk mengunduh template ini.' });
    return;
  }
  try {
    const db = getDb();
    const { filename, buffer } = await buildTemplateBuffer(db, rawTarget);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error('Template generation error:', err);
    res.status(500).json({ error: 'Gagal membuat template Excel.' });
  }
});

app.get('/api/export/:target.xlsx', requireAuth, async (req: AuthedRequest, res) => {
  const rawTarget = String(req.params.target || '');
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: 'Target ekspor tidak valid.' });
    return;
  }
  try {
    const db = getDb();
    const { filename, buffer } = await buildExportBuffer(db, rawTarget);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error('Export generation error:', err);
    res.status(500).json({ error: 'Gagal membuat file ekspor Excel.' });
  }
});

app.post('/api/import/:target/preview', requireAuth, async (req: AuthedRequest, res) => {
  const rawTarget = String(req.params.target || '');
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: 'Target import tidak valid.' });
    return;
  }
  if (!canImportTarget(req.authUser!.role, rawTarget)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk mengimpor data ini.' });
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
      parsed.data.duplicateMode as DuplicateMode
    );
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/import/:target/commit', requireAuth, async (req: AuthedRequest, res) => {
  const rawTarget = String(req.params.target || '');
  if (!isValidImportTarget(rawTarget)) {
    res.status(400).json({ error: 'Target import tidak valid.' });
    return;
  }
  if (!canImportTarget(req.authUser!.role, rawTarget)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk mengimpor data ini.' });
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
      parsed.data.duplicateMode as DuplicateMode,
      req.authUser!.id
    );
    if (summary.created > 0 || summary.updated > 0) {
      persistDb(db);
    }
    res.json({
      summary,
      snapshot: buildSnapshot(db, req.authUser!.role),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal memproses import file Excel/CSV.';
    res.status(400).json({ error: message });
  }
});

// Avoid unused import warnings
void nextBarcode;

// ---------- STATIC / VITE INTEGRATION ----------

const PORT = Number(process.env.PORT) || 3000;

async function startServer(): Promise<void> {
  // Ensure DB exists on startup
  getDb();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIMSAR SMKN 1 Geger server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SIMSAR server:', err);
  process.exit(1);
});
