export const MARIADB_SCHEMA_SQL = `-- ============================================================================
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
