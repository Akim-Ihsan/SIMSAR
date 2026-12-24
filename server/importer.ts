import ExcelJS from 'exceljs';
import { z } from 'zod';
import {
  adjustConditionCounts,
  generateUnitsForItem,
  nextId,
  nextKodeInventaris,
  type SimsarDatabase,
} from './db.ts';
import {
  computeKondisi,
  type Inventaris,
  type KondisiBarang,
  type ModePelacakan,
  type StatusFisik,
  type StatusInventaris,
} from '../src/types/simsar.ts';

export type ImportTarget =
  | 'ruangan'
  | 'kategori'
  | 'sumber-dana'
  | 'kepemilikan'
  | 'inventaris';

export type DuplicateMode = 'skip' | 'update';

export type ImportRowStatus = 'baru' | 'update' | 'duplikat' | 'error';

export interface ImportPreviewRow {
  rowNumber: number;
  status: ImportRowStatus;
  keyLabel: string;
  title: string;
  detail: string;
  message: string;
}

export interface ImportPreviewResult {
  target: ImportTarget;
  filename: string;
  totalRows: number;
  summary: {
    baru: number;
    update: number;
    duplikat: number;
    error: number;
  };
  warnings: string[];
  rows: ImportPreviewRow[];
}

export interface ImportCommitResult {
  target: ImportTarget;
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  barcodesGenerated: number;
  sampleErrors: string[];
}

export const IMPORT_TARGETS: readonly ImportTarget[] = [
  'ruangan',
  'kategori',
  'sumber-dana',
  'kepemilikan',
  'inventaris',
] as const;

export const MAX_IMPORT_BYTES = 3 * 1024 * 1024; // 3 MB decoded
export const MAX_IMPORT_ROWS = 1000;

export function isValidImportTarget(value: string): value is ImportTarget {
  return (IMPORT_TARGETS as readonly string[]).includes(value);
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Prevents spreadsheet formula injection when exporting user-entered strings.
 */
function safeExcelCell(value: unknown): string | number | boolean {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value;
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[.*()/]+/g, ' ')
    .replace(/[\s_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const HEADER_ALIASES: Record<ImportTarget, Record<string, string>> = {
  ruangan: {
    kode: 'kode_ruangan',
    kode_ruangan: 'kode_ruangan',
    kode_ruang: 'kode_ruangan',
    nama: 'nama_ruangan',
    nama_ruangan: 'nama_ruangan',
    ruangan: 'nama_ruangan',
    gedung: 'gedung',
    bangunan: 'gedung',
    unit: 'unit',
    jurusan: 'unit',
    unit_jurusan: 'unit',
    penanggung_jawab: 'penanggung_jawab',
    pj: 'penanggung_jawab',
    keterangan: 'keterangan',
    catatan: 'keterangan',
    aktif: 'aktif',
    status: 'aktif',
    status_aktif: 'aktif',
  },
  kategori: {
    kode: 'kode_kategori',
    kode_kategori: 'kode_kategori',
    nama: 'nama_kategori',
    nama_kategori: 'nama_kategori',
    kategori: 'nama_kategori',
    keterangan: 'keterangan',
    deskripsi: 'keterangan',
    catatan: 'keterangan',
    aktif: 'aktif',
    status: 'aktif',
    status_aktif: 'aktif',
  },
  'sumber-dana': {
    kode: 'kode_sumber_dana',
    kode_sumber_dana: 'kode_sumber_dana',
    kode_barcode: 'kode_sumber_dana',
    nama: 'nama_sumber_dana',
    nama_sumber_dana: 'nama_sumber_dana',
    sumber_dana: 'nama_sumber_dana',
    keterangan: 'keterangan',
    deskripsi: 'keterangan',
    catatan: 'keterangan',
    aktif: 'aktif',
    status: 'aktif',
    status_aktif: 'aktif',
  },
  kepemilikan: {
    nama: 'nama_kepemilikan',
    nama_kepemilikan: 'nama_kepemilikan',
    kepemilikan: 'nama_kepemilikan',
    status_kepemilikan: 'nama_kepemilikan',
    keterangan: 'keterangan',
    deskripsi: 'keterangan',
    catatan: 'keterangan',
    aktif: 'aktif',
    status: 'aktif',
    status_aktif: 'aktif',
  },
  inventaris: {
    kode_inventaris: 'kode_inventaris',
    kode: 'kode_inventaris',
    nama_barang: 'nama_barang',
    nama: 'nama_barang',
    barang: 'nama_barang',
    kategori: 'kategori',
    kode_kategori: 'kategori',
    nama_kategori: 'kategori',
    merk: 'merk',
    merek: 'merk',
    brand: 'merk',
    tipe_model: 'tipe_model',
    tipe: 'tipe_model',
    model: 'tipe_model',
    nomor_seri: 'nomor_seri',
    no_seri: 'nomor_seri',
    serial: 'nomor_seri',
    serial_number: 'nomor_seri',
    jumlah: 'jumlah',
    jml: 'jumlah',
    qty: 'jumlah',
    jumlah_baik: 'jumlah_baik',
    baik: 'jumlah_baik',
    jumlah_rusak_ringan: 'jumlah_rusak_ringan',
    rusak_ringan: 'jumlah_rusak_ringan',
    rr: 'jumlah_rusak_ringan',
    jumlah_rusak_berat: 'jumlah_rusak_berat',
    rusak_berat: 'jumlah_rusak_berat',
    rb: 'jumlah_rusak_berat',
    ruangan: 'ruangan',
    kode_ruangan: 'ruangan',
    nama_ruangan: 'ruangan',
    lokasi: 'ruangan',
    penanggung_jawab: 'penanggung_jawab',
    pj: 'penanggung_jawab',
    tahun_perolehan: 'tahun_perolehan',
    tahun: 'tahun_perolehan',
    tanggal_perolehan: 'tanggal_perolehan',
    tgl_perolehan: 'tanggal_perolehan',
    tanggal: 'tanggal_perolehan',
    sumber_dana: 'sumber_dana',
    kode_sumber_dana: 'sumber_dana',
    nama_sumber_dana: 'sumber_dana',
    nilai_perolehan: 'nilai_perolehan',
    nilai: 'nilai_perolehan',
    harga: 'nilai_perolehan',
    harga_total: 'nilai_perolehan',
    kepemilikan: 'kepemilikan',
    nama_kepemilikan: 'kepemilikan',
    status_fisik: 'status_fisik',
    status_inventaris: 'status_inventaris',
    mode_pelacakan: 'mode_pelacakan',
    pelacakan: 'mode_pelacakan',
    barcode_mode: 'mode_pelacakan',
    keterangan: 'keterangan',
    catatan: 'keterangan',
  },
};

function parseBooleanCell(raw: string, defaultVal = true): boolean {
  const v = raw.trim().toLowerCase();
  if (!v) return defaultVal;
  if (['ya', 'y', 'true', '1', 'aktif', 'active', 'yes'].includes(v)) return true;
  if (['tidak', 't', 'n', 'false', '0', 'nonaktif', 'tidak aktif', 'inactive', 'no'].includes(v)) {
    return false;
  }
  return defaultVal;
}

function parseNumberCell(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/^Rp\.?\s*/i, '')
    .replace(/\s+/g, '');
  if (!cleaned) return 0;
  // Handle Indonesian format "1.500.000,50" vs standard "1500000.50"
  let normalized = cleaned;
  if (cleaned.includes('.') && cleaned.includes(',')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replaceAll('.', '').replace(',', '.');
    } else {
      normalized = cleaned.replaceAll(',', '');
    }
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replaceAll('.', '');
  } else if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replaceAll(',', '');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}

function normalizeDateCell(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

function extractExcelCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'Aktif' : 'Nonaktif';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return extractExcelCellText(value.result as ExcelJS.CellValue);
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('').trim();
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
  }
  return '';
}

/**
 * Quote-safe RFC-4180 CSV parser supporting both comma and semicolon delimiters.
 */
function parseCsvText(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const firstLineEnd = cleaned.indexOf('\n');
  const firstLine = firstLineEnd === -1 ? cleaned : cleaned.slice(0, firstLineEnd);
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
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
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell !== ''));
}

interface ParsedRow {
  rowNumber: number;
  fields: Map<string, string>;
}

function decodeUploadedFile(filename: string, dataUrl: string): { ext: '.xlsx' | '.csv'; buffer: Buffer } {
  const safeName = filename.trim().toLowerCase();
  let ext: '.xlsx' | '.csv';
  if (safeName.endsWith('.xlsx')) {
    ext = '.xlsx';
  } else if (safeName.endsWith('.csv')) {
    ext = '.csv';
  } else {
    throw new Error('Format file tidak didukung. Gunakan file .xlsx (Excel) atau .csv.');
  }

  const base64Part = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  if (!base64Part || base64Part.length > Math.ceil((MAX_IMPORT_BYTES * 4) / 3) + 128) {
    throw new Error('Ukuran file melebihi batas maksimal 3 MB.');
  }
  const buffer = Buffer.from(base64Part, 'base64');
  if (buffer.length === 0) {
    throw new Error('File kosong atau tidak dapat dibaca.');
  }
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new Error('Ukuran file melebihi batas maksimal 3 MB.');
  }

  if (ext === '.xlsx') {
    // Verify ZIP/XLSX magic header: PK\x03\x04
    if (
      buffer.length < 4 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b ||
      buffer[2] !== 0x03 ||
      buffer[3] !== 0x04
    ) {
      throw new Error('Isi file .xlsx tidak valid atau rusak. Gunakan template Excel dari SIMSAR.');
    }
  }

  return { ext, buffer };
}

async function parseUploadRows(
  target: ImportTarget,
  filename: string,
  dataUrl: string
): Promise<{ rows: ParsedRow[]; warnings: string[] }> {
  const { ext, buffer } = decodeUploadedFile(filename, dataUrl);
  const warnings: string[] = [];
  let matrix: string[][] = [];

  if (ext === '.csv') {
    matrix = parseCsvText(buffer.toString('utf8'));
  } else {
    const workbook = new ExcelJS.Workbook();
    // Parse strictly in memory; never extract zip entries to disk.
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new Error('Workbook Excel tidak memiliki sheet data.');
    }
    if (workbook.worksheets.length > 1) {
      warnings.push(`Hanya membaca sheet pertama ("${sheet.name}").`);
    }
    const maxCol = Math.min(sheet.columnCount || 40, 40);
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (matrix.length >= MAX_IMPORT_ROWS + 2) return;
      const values: string[] = [];
      for (let c = 1; c <= maxCol; c++) {
        values.push(extractExcelCellText(row.getCell(c).value));
      }
      if (values.some((v) => v !== '')) {
        matrix.push(values);
      }
    });
  }

  if (matrix.length < 2) {
    throw new Error('File harus memiliki 1 baris judul kolom dan minimal 1 baris data.');
  }

  const aliases = HEADER_ALIASES[target];
  const rawHeaders = matrix[0];
  const headerMap = new Map<number, string>();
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

  const rows: ParsedRow[] = [];
  dataRows.forEach((vals, idx) => {
    const fields = new Map<string, string>();
    let hasValue = false;
    headerMap.forEach((canonical, colIdx) => {
      const cell = (vals[colIdx] ?? '').trim();
      // Remove single-quote formula neutralization marker on re-import
      const clean = cell.startsWith("'") && /^[=+\-@]/.test(cell.slice(1)) ? cell.slice(1) : cell;
      if (clean !== '') hasValue = true;
      fields.set(canonical, clean);
    });
    if (hasValue) {
      rows.push({
        rowNumber: idx + 2,
        fields,
      });
    }
  });

  if (rows.length === 0) {
    throw new Error('Tidak ditemukan baris data yang terisi.');
  }

  return { rows, warnings };
}

function getField(fields: Map<string, string>, key: string): string {
  return (fields.get(key) ?? '').trim();
}

const ruanganRowSchema = z.object({
  kode_ruangan: z.string().trim().min(1, 'Kode ruangan wajib diisi').max(40),
  nama_ruangan: z.string().trim().min(2, 'Nama ruangan minimal 2 karakter').max(150),
  gedung: z.string().trim().max(120),
  unit: z.string().trim().max(120),
  penanggung_jawab: z.string().trim().max(150),
  keterangan: z.string().trim().max(500),
  aktif: z.boolean(),
});

const kategoriRowSchema = z.object({
  kode_kategori: z.string().trim().min(1, 'Kode kategori wajib diisi').max(40),
  nama_kategori: z.string().trim().min(2, 'Nama kategori minimal 2 karakter').max(150),
  keterangan: z.string().trim().max(500),
  aktif: z.boolean(),
});

const sumberDanaRowSchema = z.object({
  kode_sumber_dana: z.string().trim().min(2, 'Kode minimal 2 karakter huruf/angka').max(16),
  nama_sumber_dana: z.string().trim().min(2, 'Nama sumber dana wajib diisi').max(150),
  keterangan: z.string().trim().max(500),
  aktif: z.boolean(),
});

const kepemilikanRowSchema = z.object({
  nama_kepemilikan: z.string().trim().min(2, 'Nama kepemilikan wajib diisi').max(150),
  keterangan: z.string().trim().max(500),
  aktif: z.boolean(),
});

type EvaluatedAction =
  | { kind: 'error'; preview: ImportPreviewRow }
  | { kind: 'skip'; preview: ImportPreviewRow }
  | {
      kind: 'create' | 'update';
      preview: ImportPreviewRow;
      apply: (db: SimsarDatabase, actorId: number, ts: string) => { barcodesGenerated?: number };
    };

function evaluateRows(
  db: SimsarDatabase,
  target: ImportTarget,
  parsedRows: ParsedRow[],
  duplicateMode: DuplicateMode
): EvaluatedAction[] {
  const seenKeys = new Set<string>();
  const actions: EvaluatedAction[] = [];

  for (const row of parsedRows) {
    const f = row.fields;

    if (target === 'ruangan') {
      const kode = getField(f, 'kode_ruangan').toUpperCase();
      const parsed = ruanganRowSchema.safeParse({
        kode_ruangan: kode,
        nama_ruangan: getField(f, 'nama_ruangan'),
        gedung: getField(f, 'gedung'),
        unit: getField(f, 'unit'),
        penanggung_jawab: getField(f, 'penanggung_jawab'),
        keterangan: getField(f, 'keterangan'),
        aktif: parseBooleanCell(getField(f, 'aktif'), true),
      });
      if (!parsed.success) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kode || '-',
            title: getField(f, 'nama_ruangan') || '-',
            detail: '-',
            message: parsed.error.issues[0]?.message || 'Data tidak valid.',
          },
        });
        continue;
      }
      if (seenKeys.has(kode)) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kode,
            title: parsed.data.nama_ruangan,
            detail: [parsed.data.gedung, parsed.data.unit].filter(Boolean).join(' · ') || '-',
            message: `Kode ruangan "${kode}" ganda di dalam file.`,
          },
        });
        continue;
      }
      seenKeys.add(kode);
      const existing = db.ruangan.find((r) => r.kode_ruangan.toUpperCase() === kode);
      const detail = [parsed.data.gedung, parsed.data.unit, parsed.data.penanggung_jawab]
        .filter(Boolean)
        .join(' · ') || '-';
      if (existing) {
        if (duplicateMode === 'skip') {
          actions.push({
            kind: 'skip',
            preview: {
              rowNumber: row.rowNumber,
              status: 'duplikat',
              keyLabel: kode,
              title: parsed.data.nama_ruangan,
              detail,
              message: 'Sudah ada — akan dilewati.',
            },
          });
        } else {
          actions.push({
            kind: 'update',
            preview: {
              rowNumber: row.rowNumber,
              status: 'update',
              keyLabel: kode,
              title: parsed.data.nama_ruangan,
              detail,
              message: 'Kode ditemukan — data akan diperbarui.',
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.ruangan.find((r) => r.id === existing.id);
              if (t) {
                Object.assign(t, parsed.data, { updated_at: ts });
              }
              return {};
            },
          });
        }
      } else {
        actions.push({
          kind: 'create',
          preview: {
            rowNumber: row.rowNumber,
            status: 'baru',
            keyLabel: kode,
            title: parsed.data.nama_ruangan,
            detail,
            message: 'Siap ditambahkan.',
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.ruangan.push({
              id: nextId(targetDb, 'ruangan'),
              ...parsed.data,
              created_at: ts,
              updated_at: ts,
            });
            return {};
          },
        });
      }
      continue;
    }

    if (target === 'kategori') {
      const kode = getField(f, 'kode_kategori').toUpperCase();
      const parsed = kategoriRowSchema.safeParse({
        kode_kategori: kode,
        nama_kategori: getField(f, 'nama_kategori'),
        keterangan: getField(f, 'keterangan'),
        aktif: parseBooleanCell(getField(f, 'aktif'), true),
      });
      if (!parsed.success) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kode || '-',
            title: getField(f, 'nama_kategori') || '-',
            detail: '-',
            message: parsed.error.issues[0]?.message || 'Data tidak valid.',
          },
        });
        continue;
      }
      if (seenKeys.has(kode)) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kode,
            title: parsed.data.nama_kategori,
            detail: parsed.data.keterangan || '-',
            message: `Kode kategori "${kode}" ganda di dalam file.`,
          },
        });
        continue;
      }
      seenKeys.add(kode);
      const existing = db.kategori.find((k) => k.kode_kategori.toUpperCase() === kode);
      if (existing) {
        if (duplicateMode === 'skip') {
          actions.push({
            kind: 'skip',
            preview: {
              rowNumber: row.rowNumber,
              status: 'duplikat',
              keyLabel: kode,
              title: parsed.data.nama_kategori,
              detail: parsed.data.keterangan || '-',
              message: 'Sudah ada — akan dilewati.',
            },
          });
        } else {
          actions.push({
            kind: 'update',
            preview: {
              rowNumber: row.rowNumber,
              status: 'update',
              keyLabel: kode,
              title: parsed.data.nama_kategori,
              detail: parsed.data.keterangan || '-',
              message: 'Kode ditemukan — data akan diperbarui.',
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.kategori.find((k) => k.id === existing.id);
              if (t) Object.assign(t, parsed.data, { updated_at: ts });
              return {};
            },
          });
        }
      } else {
        actions.push({
          kind: 'create',
          preview: {
            rowNumber: row.rowNumber,
            status: 'baru',
            keyLabel: kode,
            title: parsed.data.nama_kategori,
            detail: parsed.data.keterangan || '-',
            message: 'Siap ditambahkan.',
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.kategori.push({
              id: nextId(targetDb, 'kategori'),
              ...parsed.data,
              created_at: ts,
              updated_at: ts,
            });
            return {};
          },
        });
      }
      continue;
    }

    if (target === 'sumber-dana') {
      const kode = getField(f, 'kode_sumber_dana').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const parsed = sumberDanaRowSchema.safeParse({
        kode_sumber_dana: kode,
        nama_sumber_dana: getField(f, 'nama_sumber_dana'),
        keterangan: getField(f, 'keterangan'),
        aktif: parseBooleanCell(getField(f, 'aktif'), true),
      });
      if (!parsed.success) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kode || '-',
            title: getField(f, 'nama_sumber_dana') || '-',
            detail: '-',
            message: parsed.error.issues[0]?.message || 'Data tidak valid.',
          },
        });
        continue;
      }
      if (seenKeys.has(kode)) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kode,
            title: parsed.data.nama_sumber_dana,
            detail: parsed.data.keterangan || '-',
            message: `Kode sumber dana "${kode}" ganda di dalam file.`,
          },
        });
        continue;
      }
      seenKeys.add(kode);
      const existing = db.sumber_dana.find((s) => s.kode_sumber_dana.toUpperCase() === kode);
      if (existing) {
        if (duplicateMode === 'skip') {
          actions.push({
            kind: 'skip',
            preview: {
              rowNumber: row.rowNumber,
              status: 'duplikat',
              keyLabel: kode,
              title: parsed.data.nama_sumber_dana,
              detail: parsed.data.keterangan || '-',
              message: 'Sudah ada — akan dilewati.',
            },
          });
        } else {
          actions.push({
            kind: 'update',
            preview: {
              rowNumber: row.rowNumber,
              status: 'update',
              keyLabel: kode,
              title: parsed.data.nama_sumber_dana,
              detail: parsed.data.keterangan || '-',
              message: 'Kode ditemukan — data akan diperbarui.',
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.sumber_dana.find((s) => s.id === existing.id);
              if (t) Object.assign(t, parsed.data, { updated_at: ts });
              return {};
            },
          });
        }
      } else {
        actions.push({
          kind: 'create',
          preview: {
            rowNumber: row.rowNumber,
            status: 'baru',
            keyLabel: kode,
            title: parsed.data.nama_sumber_dana,
            detail: parsed.data.keterangan || '-',
            message: 'Siap ditambahkan.',
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.sumber_dana.push({
              id: nextId(targetDb, 'sumber_dana'),
              ...parsed.data,
              created_at: ts,
              updated_at: ts,
            });
            return {};
          },
        });
      }
      continue;
    }

    if (target === 'kepemilikan') {
      const nama = getField(f, 'nama_kepemilikan');
      const key = nama.toLowerCase();
      const parsed = kepemilikanRowSchema.safeParse({
        nama_kepemilikan: nama,
        keterangan: getField(f, 'keterangan'),
        aktif: parseBooleanCell(getField(f, 'aktif'), true),
      });
      if (!parsed.success) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: '-',
            title: nama || '-',
            detail: '-',
            message: parsed.error.issues[0]?.message || 'Data tidak valid.',
          },
        });
        continue;
      }
      if (seenKeys.has(key)) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: '-',
            title: parsed.data.nama_kepemilikan,
            detail: parsed.data.keterangan || '-',
            message: `Nama kepemilikan "${nama}" ganda di dalam file.`,
          },
        });
        continue;
      }
      seenKeys.add(key);
      const existing = db.kepemilikan.find((k) => k.nama_kepemilikan.toLowerCase() === key);
      if (existing) {
        if (duplicateMode === 'skip') {
          actions.push({
            kind: 'skip',
            preview: {
              rowNumber: row.rowNumber,
              status: 'duplikat',
              keyLabel: '-',
              title: parsed.data.nama_kepemilikan,
              detail: parsed.data.keterangan || '-',
              message: 'Sudah ada — akan dilewati.',
            },
          });
        } else {
          actions.push({
            kind: 'update',
            preview: {
              rowNumber: row.rowNumber,
              status: 'update',
              keyLabel: '-',
              title: parsed.data.nama_kepemilikan,
              detail: parsed.data.keterangan || '-',
              message: 'Nama ditemukan — data akan diperbarui.',
            },
            apply: (targetDb, _actorId, ts) => {
              const t = targetDb.kepemilikan.find((k) => k.id === existing.id);
              if (t) Object.assign(t, parsed.data, { updated_at: ts });
              return {};
            },
          });
        }
      } else {
        actions.push({
          kind: 'create',
          preview: {
            rowNumber: row.rowNumber,
            status: 'baru',
            keyLabel: '-',
            title: parsed.data.nama_kepemilikan,
            detail: parsed.data.keterangan || '-',
            message: 'Siap ditambahkan.',
          },
          apply: (targetDb, _actorId, ts) => {
            targetDb.kepemilikan.push({
              id: nextId(targetDb, 'kepemilikan'),
              ...parsed.data,
              created_at: ts,
              updated_at: ts,
            });
            return {};
          },
        });
      }
      continue;
    }

    // ---------- INVENTARIS ----------
    const kodeInv = getField(f, 'kode_inventaris').toUpperCase();
    const namaBarang = getField(f, 'nama_barang');
    const katRef = getField(f, 'kategori');
    const roomRef = getField(f, 'ruangan');
    const sdRef = getField(f, 'sumber_dana');
    const milikRef = getField(f, 'kepemilikan');

    if (namaBarang.length < 2) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang || '-',
          detail: roomRef || '-',
          message: 'Nama barang minimal 2 karakter.',
        },
      });
      continue;
    }
    if (namaBarang.length > 250) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang.slice(0, 40),
          detail: roomRef || '-',
          message: 'Nama barang maksimal 250 karakter.',
        },
      });
      continue;
    }

    const kategori = db.kategori.find(
      (k) =>
        k.kode_kategori.toLowerCase() === katRef.toLowerCase() ||
        k.nama_kategori.toLowerCase() === katRef.toLowerCase()
    );
    if (!kategori) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang,
          detail: katRef || '-',
          message: `Kategori "${katRef || '(kosong)'}" tidak ditemukan di Master Kategori.`,
        },
      });
      continue;
    }

    const ruangan = db.ruangan.find(
      (r) =>
        r.kode_ruangan.toLowerCase() === roomRef.toLowerCase() ||
        r.nama_ruangan.toLowerCase() === roomRef.toLowerCase()
    );
    if (!ruangan) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang,
          detail: roomRef || '-',
          message: `Ruangan "${roomRef || '(kosong)'}" tidak ditemukan di Master Ruangan.`,
        },
      });
      continue;
    }

    let sumberDanaId: number | null = null;
    if (sdRef) {
      const sd = db.sumber_dana.find(
        (s) =>
          s.kode_sumber_dana.toLowerCase() === sdRef.toLowerCase() ||
          s.nama_sumber_dana.toLowerCase() === sdRef.toLowerCase()
      );
      if (!sd) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kodeInv || 'AUTO',
            title: namaBarang,
            detail: sdRef,
            message: `Sumber dana "${sdRef}" tidak ditemukan di Master Sumber Dana.`,
          },
        });
        continue;
      }
      sumberDanaId = sd.id;
    }

    let kepemilikanId: number | null = null;
    if (milikRef) {
      const kp = db.kepemilikan.find(
        (k) => k.nama_kepemilikan.toLowerCase() === milikRef.toLowerCase()
      );
      if (!kp) {
        actions.push({
          kind: 'error',
          preview: {
            rowNumber: row.rowNumber,
            status: 'error',
            keyLabel: kodeInv || 'AUTO',
            title: namaBarang,
            detail: milikRef,
            message: `Kepemilikan "${milikRef}" tidak ditemukan di Master Kepemilikan.`,
          },
        });
        continue;
      }
      kepemilikanId = kp.id;
    }

    const jumlahRaw = getField(f, 'jumlah');
    const jumlah = Math.floor(parseNumberCell(jumlahRaw || '1'));
    if (!Number.isFinite(jumlah) || jumlah < 1 || jumlah > 10000) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: 'Jumlah harus berupa angka antara 1 sampai 10.000.',
        },
      });
      continue;
    }

    const rr = Math.max(0, Math.floor(parseNumberCell(getField(f, 'jumlah_rusak_ringan') || '0') || 0));
    const rb = Math.max(0, Math.floor(parseNumberCell(getField(f, 'jumlah_rusak_berat') || '0') || 0));
    if (rr + rb > jumlah) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: `Rusak ringan (${rr}) + rusak berat (${rb}) melebihi jumlah (${jumlah}).`,
        },
      });
      continue;
    }
    const baik = jumlah - rr - rb;

    const currentYear = new Date().getFullYear();
    const tahunParsed = Math.floor(
      parseNumberCell(getField(f, 'tahun_perolehan') || String(currentYear))
    );
    const tahun =
      Number.isFinite(tahunParsed) && tahunParsed >= 1980 && tahunParsed <= 2100
        ? tahunParsed
        : currentYear;

    const nilaiParsed = parseNumberCell(getField(f, 'nilai_perolehan') || '0');
    if (!Number.isFinite(nilaiParsed) || nilaiParsed < 0 || nilaiParsed > 999_999_999_999) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: 'Nilai perolehan tidak valid.',
        },
      });
      continue;
    }

    const rawMode = getField(f, 'mode_pelacakan').toLowerCase();
    const modePelacakan: ModePelacakan = rawMode.includes('kolek') ? 'kolektif' : 'unit';

    const rawFisik = getField(f, 'status_fisik').toLowerCase();
    const statusFisik: StatusFisik = rawFisik === 'hilang' ? 'Hilang' : 'Ada';

    const rawStatusInv = getField(f, 'status_inventaris').toLowerCase();
    const statusInventaris: StatusInventaris = rawStatusInv.includes('hapus')
      ? 'Dihapuskan'
      : rawStatusInv.includes('tidak') || rawStatusInv.includes('non')
        ? 'Tidak Aktif'
        : 'Aktif';

    const tglPerolehan = normalizeDateCell(getField(f, 'tanggal_perolehan')) || todayDate();
    const merk = getField(f, 'merk').slice(0, 120);
    const tipeModel = getField(f, 'tipe_model').slice(0, 250);
    const nomorSeri = getField(f, 'nomor_seri').slice(0, 150);
    const pj = getField(f, 'penanggung_jawab').slice(0, 150);
    const keterangan = getField(f, 'keterangan').slice(0, 2000);
    const kondisi: KondisiBarang = computeKondisi(rr, rb);

    if (kodeInv && seenKeys.has(kodeInv)) {
      actions.push({
        kind: 'error',
        preview: {
          rowNumber: row.rowNumber,
          status: 'error',
          keyLabel: kodeInv,
          title: namaBarang,
          detail: ruangan.nama_ruangan,
          message: `Kode inventaris "${kodeInv}" ganda di dalam file.`,
        },
      });
      continue;
    }
    if (kodeInv) seenKeys.add(kodeInv);

    const existing = kodeInv
      ? db.inventaris.find((i) => i.kode_inventaris.toUpperCase() === kodeInv)
      : undefined;

    const detailStr = `${ruangan.nama_ruangan} · ${kategori.kode_kategori} · ${jumlah} unit (${modePelacakan})`;

    if (existing) {
      if (duplicateMode === 'skip') {
        actions.push({
          kind: 'skip',
          preview: {
            rowNumber: row.rowNumber,
            status: 'duplikat',
            keyLabel: kodeInv,
            title: namaBarang,
            detail: detailStr,
            message: 'Kode sudah ada — akan dilewati.',
          },
        });
      } else {
        actions.push({
          kind: 'update',
          preview: {
            rowNumber: row.rowNumber,
            status: 'update',
            keyLabel: kodeInv,
            title: namaBarang,
            detail: detailStr,
            message: 'Kode ditemukan — data barang akan diperbarui.',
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
            if (modePelacakan === 'unit') {
              const createdUnits = generateUnitsForItem(targetDb, targetItem, targetItem.jumlah);
              barcodesGenerated = createdUnits.length;
            }
            targetDb.inventaris_riwayat.push({
              id: nextId(targetDb, 'inventaris_riwayat'),
              inventaris_id: targetItem.id,
              berita_acara_id: null,
              jenis_transaksi: 'Pembaruan via Import Excel',
              pj_lama: oldPj || '-',
              pj_baru: targetItem.penanggung_jawab || '-',
              ruangan_lama_id: oldRoom,
              ruangan_baru_id: targetItem.ruangan_id,
              jumlah: targetItem.jumlah,
              kondisi: targetItem.kondisi,
              tanggal: todayDate(),
              keterangan: 'Diperbarui dari unggahan Excel/CSV.',
              created_by: actorId,
              created_at: ts,
            });
            return { barcodesGenerated };
          },
        });
      }
    } else {
      actions.push({
        kind: 'create',
        preview: {
          rowNumber: row.rowNumber,
          status: 'baru',
          keyLabel: kodeInv || 'AUTO',
          title: namaBarang,
          detail: detailStr,
          message:
            modePelacakan === 'unit'
              ? `Siap ditambahkan + ${jumlah} barcode unit otomatis.`
              : 'Siap ditambahkan (mode kolektif).',
        },
        apply: (targetDb, actorId, ts) => {
          const finalKode = kodeInv || nextKodeInventaris(targetDb, tahun);
          const item: Inventaris = {
            id: nextId(targetDb, 'inventaris'),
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
            updated_at: ts,
          };
          targetDb.inventaris.push(item);
          let barcodesGenerated = 0;
          if (item.mode_pelacakan === 'unit') {
            const createdUnits = generateUnitsForItem(targetDb, item, item.jumlah);
            barcodesGenerated = createdUnits.length;
          }
          targetDb.inventaris_riwayat.push({
            id: nextId(targetDb, 'inventaris_riwayat'),
            inventaris_id: item.id,
            berita_acara_id: null,
            jenis_transaksi: 'Pencatatan Awal (Import)',
            pj_lama: '-',
            pj_baru: item.penanggung_jawab || '-',
            ruangan_lama_id: null,
            ruangan_baru_id: item.ruangan_id,
            jumlah: item.jumlah,
            kondisi: item.kondisi,
            tanggal: todayDate(),
            keterangan: 'Diimpor secara massal melalui file Excel/CSV.',
            created_by: actorId,
            created_at: ts,
          });
          return { barcodesGenerated };
        },
      });
    }
  }

  return actions;
}

export async function previewImportFile(
  db: SimsarDatabase,
  target: ImportTarget,
  filename: string,
  dataUrl: string,
  duplicateMode: DuplicateMode
): Promise<ImportPreviewResult> {
  const { rows, warnings } = await parseUploadRows(target, filename, dataUrl);
  const actions = evaluateRows(db, target, rows, duplicateMode);

  const summary = { baru: 0, update: 0, duplikat: 0, error: 0 };
  for (const a of actions) {
    if (a.preview.status === 'baru') summary.baru += 1;
    else if (a.preview.status === 'update') summary.update += 1;
    else if (a.preview.status === 'duplikat') summary.duplikat += 1;
    else summary.error += 1;
  }

  return {
    target,
    filename,
    totalRows: actions.length,
    summary,
    warnings,
    rows: actions.map((a) => a.preview),
  };
}

export async function commitImportFile(
  db: SimsarDatabase,
  target: ImportTarget,
  filename: string,
  dataUrl: string,
  duplicateMode: DuplicateMode,
  actorId: number
): Promise<ImportCommitResult> {
  const { rows } = await parseUploadRows(target, filename, dataUrl);
  const actions = evaluateRows(db, target, rows, duplicateMode);
  const ts = nowIso();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;
  let barcodesGenerated = 0;
  const sampleErrors: string[] = [];

  for (const a of actions) {
    if (a.kind === 'error') {
      errors += 1;
      if (sampleErrors.length < 5) {
        sampleErrors.push(`Baris ${a.preview.rowNumber}: ${a.preview.message}`);
      }
      continue;
    }
    if (a.kind === 'skip') {
      skipped += 1;
      continue;
    }
    const res = a.apply(db, actorId, ts);
    if (res.barcodesGenerated) barcodesGenerated += res.barcodesGenerated;
    if (a.kind === 'create') created += 1;
    else updated += 1;
  }

  return {
    target,
    created,
    updated,
    skipped,
    errors,
    barcodesGenerated,
    sampleErrors,
  };
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF2B1463' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF4C1D95' } },
    };
  });
}

function styleExampleRow(row: ExcelJS.Row): void {
  row.height = 20;
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF3F0FF' },
    };
    cell.font = { color: { argb: 'FF334155' }, size: 10 };
  });
}

export async function buildTemplateBuffer(
  db: SimsarDatabase,
  target: ImportTarget
): Promise<{ filename: string; buffer: Buffer }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIMSAR SMK Negeri 1 Geger';
  wb.created = new Date();

  const sheet = wb.addWorksheet('Data Import', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const guide = wb.addWorksheet('Petunjuk');
  guide.columns = [
    { header: 'Kolom', key: 'kolom', width: 24 },
    { header: 'Wajib?', key: 'wajib', width: 12 },
    { header: 'Keterangan / Nilai yang Diizinkan', key: 'ket', width: 64 },
  ];
  styleHeaderRow(guide.getRow(1));

  if (target === 'ruangan') {
    sheet.columns = [
      { header: 'kode_ruangan', key: 'kode_ruangan', width: 18 },
      { header: 'nama_ruangan', key: 'nama_ruangan', width: 28 },
      { header: 'gedung', key: 'gedung', width: 20 },
      { header: 'unit', key: 'unit', width: 20 },
      { header: 'penanggung_jawab', key: 'penanggung_jawab', width: 24 },
      { header: 'keterangan', key: 'keterangan', width: 32 },
      { header: 'aktif', key: 'aktif', width: 12 },
    ];
    styleHeaderRow(sheet.getRow(1));
    const r1 = sheet.addRow({
      kode_ruangan: 'R-TKJ-02',
      nama_ruangan: 'Lab TKJ 2',
      gedung: 'Gedung Utama',
      unit: 'TKJ',
      penanggung_jawab: 'Kepala Lab TKJ 2',
      keterangan: 'Contoh baris — silakan ubah/hapus sebelum import',
      aktif: 'Aktif',
    });
    styleExampleRow(r1);
    const r2 = sheet.addRow({
      kode_ruangan: 'R-RPL-01',
      nama_ruangan: 'Lab RPL 1',
      gedung: 'Gedung B',
      unit: 'RPL',
      penanggung_jawab: '',
      keterangan: '',
      aktif: 'Aktif',
    });
    styleExampleRow(r2);

    guide.addRows([
      { kolom: 'kode_ruangan', wajib: 'Wajib', ket: 'Kode unik ruangan, huruf besar/angka/tanda hubung (contoh: R-TKJ-02).' },
      { kolom: 'nama_ruangan', wajib: 'Wajib', ket: 'Nama lengkap ruangan (minimal 2 karakter).' },
      { kolom: 'gedung', wajib: 'Opsional', ket: 'Nama gedung lokasi ruangan.' },
      { kolom: 'unit', wajib: 'Opsional', ket: 'Nama jurusan, program keahlian, atau unit kerja.' },
      { kolom: 'penanggung_jawab', wajib: 'Opsional', ket: 'Nama/jabatan penanggung jawab ruangan.' },
      { kolom: 'keterangan', wajib: 'Opsional', ket: 'Catatan tambahan mengenai ruangan.' },
      { kolom: 'aktif', wajib: 'Opsional', ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak". Kosong dianggap Aktif.' },
    ]);
    return { filename: 'template-import-ruangan.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }

  if (target === 'kategori') {
    sheet.columns = [
      { header: 'kode_kategori', key: 'kode_kategori', width: 18 },
      { header: 'nama_kategori', key: 'nama_kategori', width: 28 },
      { header: 'keterangan', key: 'keterangan', width: 42 },
      { header: 'aktif', key: 'aktif', width: 12 },
    ];
    styleHeaderRow(sheet.getRow(1));
    styleExampleRow(
      sheet.addRow({
        kode_kategori: 'JARINGAN',
        nama_kategori: 'Perangkat Jaringan',
        keterangan: 'Router, switch, access point, rack server (contoh)',
        aktif: 'Aktif',
      })
    );
    guide.addRows([
      { kolom: 'kode_kategori', wajib: 'Wajib', ket: 'Kode unik kategori (contoh: KOMJAR, AV, FURN).' },
      { kolom: 'nama_kategori', wajib: 'Wajib', ket: 'Nama kategori barang (minimal 2 karakter).' },
      { kolom: 'keterangan', wajib: 'Opsional', ket: 'Penjelasan cakupan barang pada kategori ini.' },
      { kolom: 'aktif', wajib: 'Opsional', ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak".' },
    ]);
    return { filename: 'template-import-kategori.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }

  if (target === 'sumber-dana') {
    sheet.columns = [
      { header: 'kode_sumber_dana', key: 'kode_sumber_dana', width: 20 },
      { header: 'nama_sumber_dana', key: 'nama_sumber_dana', width: 28 },
      { header: 'keterangan', key: 'keterangan', width: 42 },
      { header: 'aktif', key: 'aktif', width: 12 },
    ];
    styleHeaderRow(sheet.getRow(1));
    styleExampleRow(
      sheet.addRow({
        kode_sumber_dana: 'BLUD',
        nama_sumber_dana: 'BLUD Sekolah',
        keterangan: 'Dipakai sebagai awalan barcode Code 128 (contoh)',
        aktif: 'Aktif',
      })
    );
    guide.addRows([
      { kolom: 'kode_sumber_dana', wajib: 'Wajib', ket: 'Kode singkat huruf/angka tanpa spasi (2–16 karakter), menjadi awalan barcode Code 128.' },
      { kolom: 'nama_sumber_dana', wajib: 'Wajib', ket: 'Nama resmi sumber anggaran.' },
      { kolom: 'keterangan', wajib: 'Opsional', ket: 'Penjelasan sumber dana.' },
      { kolom: 'aktif', wajib: 'Opsional', ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak".' },
    ]);
    return { filename: 'template-import-sumber-dana.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }

  if (target === 'kepemilikan') {
    sheet.columns = [
      { header: 'nama_kepemilikan', key: 'nama_kepemilikan', width: 28 },
      { header: 'keterangan', key: 'keterangan', width: 46 },
      { header: 'aktif', key: 'aktif', width: 12 },
    ];
    styleHeaderRow(sheet.getRow(1));
    styleExampleRow(
      sheet.addRow({
        nama_kepemilikan: 'Sewa Pakai',
        keterangan: 'Aset sewa jangka panjang dari pihak ketiga (contoh)',
        aktif: 'Aktif',
      })
    );
    guide.addRows([
      { kolom: 'nama_kepemilikan', wajib: 'Wajib', ket: 'Nama status kepemilikan unik (minimal 2 karakter).' },
      { kolom: 'keterangan', wajib: 'Opsional', ket: 'Penjelasan hukum/administrasi kepemilikan.' },
      { kolom: 'aktif', wajib: 'Opsional', ket: 'Isi "Aktif"/"Ya" atau "Nonaktif"/"Tidak".' },
    ]);
    return { filename: 'template-import-kepemilikan.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }

  // ---------- INVENTARIS TEMPLATE ----------
  const sampleRoom = db.ruangan[0]?.kode_ruangan || 'R-TKJ-01';
  const sampleKat = db.kategori.find((k) => k.kode_kategori === 'KOMJAR')?.kode_kategori || db.kategori[0]?.kode_kategori || 'KOMJAR';
  const sampleSd = db.sumber_dana.find((s) => s.kode_sumber_dana === 'BOS')?.kode_sumber_dana || db.sumber_dana[0]?.kode_sumber_dana || 'BOS';
  const sampleKp = db.kepemilikan[0]?.nama_kepemilikan || 'Milik Sekolah';

  sheet.columns = [
    { header: 'kode_inventaris', key: 'kode_inventaris', width: 18 },
    { header: 'nama_barang', key: 'nama_barang', width: 28 },
    { header: 'kategori', key: 'kategori', width: 14 },
    { header: 'merk', key: 'merk', width: 16 },
    { header: 'tipe_model', key: 'tipe_model', width: 22 },
    { header: 'nomor_seri', key: 'nomor_seri', width: 20 },
    { header: 'jumlah', key: 'jumlah', width: 10 },
    { header: 'jumlah_rusak_ringan', key: 'jumlah_rusak_ringan', width: 20 },
    { header: 'jumlah_rusak_berat', key: 'jumlah_rusak_berat', width: 19 },
    { header: 'ruangan', key: 'ruangan', width: 16 },
    { header: 'penanggung_jawab', key: 'penanggung_jawab', width: 22 },
    { header: 'tahun_perolehan', key: 'tahun_perolehan', width: 16 },
    { header: 'tanggal_perolehan', key: 'tanggal_perolehan', width: 18 },
    { header: 'sumber_dana', key: 'sumber_dana', width: 15 },
    { header: 'nilai_perolehan', key: 'nilai_perolehan', width: 18 },
    { header: 'kepemilikan', key: 'kepemilikan', width: 18 },
    { header: 'mode_pelacakan', key: 'mode_pelacakan', width: 16 },
    { header: 'status_fisik', key: 'status_fisik', width: 14 },
    { header: 'status_inventaris', key: 'status_inventaris', width: 18 },
    { header: 'keterangan', key: 'keterangan', width: 32 },
  ];
  styleHeaderRow(sheet.getRow(1));
  styleExampleRow(
    sheet.addRow({
      kode_inventaris: '',
      nama_barang: 'Laptop Praktik Siswa (Contoh)',
      kategori: sampleKat,
      merk: 'Lenovo',
      tipe_model: 'ThinkPad E14',
      nomor_seri: '',
      jumlah: 2,
      jumlah_rusak_ringan: 0,
      jumlah_rusak_berat: 0,
      ruangan: sampleRoom,
      penanggung_jawab: 'Kepala Lab TKJ',
      tahun_perolehan: new Date().getFullYear(),
      tanggal_perolehan: todayDate(),
      sumber_dana: sampleSd,
      nilai_perolehan: 18000000,
      kepemilikan: sampleKp,
      mode_pelacakan: 'unit',
      status_fisik: 'Ada',
      status_inventaris: 'Aktif',
      keterangan: 'Hapus baris contoh sebelum upload data asli',
    })
  );

  guide.addRows([
    { kolom: 'kode_inventaris', wajib: 'Opsional', ket: 'Kosongkan agar dibuat otomatis (INV-TAHUN-XXXXXX). Isi jika ingin memperbarui barang yang sudah ada.' },
    { kolom: 'nama_barang', wajib: 'Wajib', ket: 'Nama barang inventaris (minimal 2 karakter).' },
    { kolom: 'kategori', wajib: 'Wajib', ket: 'Kode atau nama kategori sesuai sheet "Referensi Master".' },
    { kolom: 'merk / tipe_model / nomor_seri', wajib: 'Opsional', ket: 'Informasi spesifikasi dan nomor seri barang.' },
    { kolom: 'jumlah', wajib: 'Wajib', ket: 'Total kuantitas barang (angka 1 sampai 10.000).' },
    { kolom: 'jumlah_rusak_ringan / jumlah_rusak_berat', wajib: 'Opsional', ket: 'Jumlah unit rusak. Jumlah baik & kondisi umum dihitung otomatis.' },
    { kolom: 'ruangan', wajib: 'Wajib', ket: 'Kode atau nama ruangan sesuai sheet "Referensi Master".' },
    { kolom: 'penanggung_jawab', wajib: 'Opsional', ket: 'Nama atau jabatan penanggung jawab.' },
    { kolom: 'tahun_perolehan', wajib: 'Opsional', ket: '4 digit tahun (default: tahun sekarang).' },
    { kolom: 'tanggal_perolehan', wajib: 'Opsional', ket: 'Format YYYY-MM-DD (contoh: 2026-08-15).' },
    { kolom: 'sumber_dana', wajib: 'Opsional', ket: 'Kode atau nama sumber dana sesuai sheet "Referensi Master".' },
    { kolom: 'nilai_perolehan', wajib: 'Opsional', ket: 'Total harga perolehan dalam Rupiah (angka tanpa Rp).' },
    { kolom: 'kepemilikan', wajib: 'Opsional', ket: 'Nama status kepemilikan sesuai sheet "Referensi Master".' },
    { kolom: 'mode_pelacakan', wajib: 'Opsional', ket: 'Isi "unit" (otomatis buat barcode Code 128 per unit) atau "kolektif".' },
    { kolom: 'status_fisik', wajib: 'Opsional', ket: 'Isi "Ada" atau "Hilang".' },
    { kolom: 'status_inventaris', wajib: 'Opsional', ket: 'Isi "Aktif", "Tidak Aktif", atau "Dihapuskan".' },
  ]);

  // Add live reference sheet so school admins never have to guess codes
  const ref = wb.addWorksheet('Referensi Master');
  ref.columns = [
    { header: 'Jenis', key: 'jenis', width: 16 },
    { header: 'Kode', key: 'kode', width: 18 },
    { header: 'Nama', key: 'nama', width: 32 },
  ];
  styleHeaderRow(ref.getRow(1));
  for (const r of db.ruangan) {
    ref.addRow({ jenis: 'Ruangan', kode: safeExcelCell(r.kode_ruangan), nama: safeExcelCell(r.nama_ruangan) });
  }
  for (const k of db.kategori) {
    ref.addRow({ jenis: 'Kategori', kode: safeExcelCell(k.kode_kategori), nama: safeExcelCell(k.nama_kategori) });
  }
  for (const s of db.sumber_dana) {
    ref.addRow({ jenis: 'Sumber Dana', kode: safeExcelCell(s.kode_sumber_dana), nama: safeExcelCell(s.nama_sumber_dana) });
  }
  for (const p of db.kepemilikan) {
    ref.addRow({ jenis: 'Kepemilikan', kode: '-', nama: safeExcelCell(p.nama_kepemilikan) });
  }

  return { filename: 'template-import-inventaris.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}

export async function buildExportBuffer(
  db: SimsarDatabase,
  target: ImportTarget
): Promise<{ filename: string; buffer: Buffer }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIMSAR SMK Negeri 1 Geger';
  const sheet = wb.addWorksheet('Data', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  if (target === 'ruangan') {
    sheet.columns = [
      { header: 'kode_ruangan', key: 'kode_ruangan', width: 18 },
      { header: 'nama_ruangan', key: 'nama_ruangan', width: 28 },
      { header: 'gedung', key: 'gedung', width: 20 },
      { header: 'unit', key: 'unit', width: 20 },
      { header: 'penanggung_jawab', key: 'penanggung_jawab', width: 24 },
      { header: 'keterangan', key: 'keterangan', width: 32 },
      { header: 'aktif', key: 'aktif', width: 12 },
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
        aktif: r.aktif ? 'Aktif' : 'Nonaktif',
      });
    }
    return {
      filename: `simsar-ruangan-${todayDate()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }

  if (target === 'kategori') {
    sheet.columns = [
      { header: 'kode_kategori', key: 'kode_kategori', width: 18 },
      { header: 'nama_kategori', key: 'nama_kategori', width: 28 },
      { header: 'keterangan', key: 'keterangan', width: 42 },
      { header: 'aktif', key: 'aktif', width: 12 },
    ];
    styleHeaderRow(sheet.getRow(1));
    for (const k of db.kategori) {
      sheet.addRow({
        kode_kategori: safeExcelCell(k.kode_kategori),
        nama_kategori: safeExcelCell(k.nama_kategori),
        keterangan: safeExcelCell(k.keterangan),
        aktif: k.aktif ? 'Aktif' : 'Nonaktif',
      });
    }
    return {
      filename: `simsar-kategori-${todayDate()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }

  if (target === 'sumber-dana') {
    sheet.columns = [
      { header: 'kode_sumber_dana', key: 'kode_sumber_dana', width: 20 },
      { header: 'nama_sumber_dana', key: 'nama_sumber_dana', width: 28 },
      { header: 'keterangan', key: 'keterangan', width: 42 },
      { header: 'aktif', key: 'aktif', width: 12 },
    ];
    styleHeaderRow(sheet.getRow(1));
    for (const s of db.sumber_dana) {
      sheet.addRow({
        kode_sumber_dana: safeExcelCell(s.kode_sumber_dana),
        nama_sumber_dana: safeExcelCell(s.nama_sumber_dana),
        keterangan: safeExcelCell(s.keterangan),
        aktif: s.aktif ? 'Aktif' : 'Nonaktif',
      });
    }
    return {
      filename: `simsar-sumber-dana-${todayDate()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }

  if (target === 'kepemilikan') {
    sheet.columns = [
      { header: 'nama_kepemilikan', key: 'nama_kepemilikan', width: 28 },
      { header: 'keterangan', key: 'keterangan', width: 46 },
      { header: 'aktif', key: 'aktif', width: 12 },
    ];
    styleHeaderRow(sheet.getRow(1));
    for (const p of db.kepemilikan) {
      sheet.addRow({
        nama_kepemilikan: safeExcelCell(p.nama_kepemilikan),
        keterangan: safeExcelCell(p.keterangan),
        aktif: p.aktif ? 'Aktif' : 'Nonaktif',
      });
    }
    return {
      filename: `simsar-kepemilikan-${todayDate()}.xlsx`,
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }

  // ---------- INVENTARIS EXPORT ----------
  sheet.columns = [
    { header: 'kode_inventaris', key: 'kode_inventaris', width: 18 },
    { header: 'nama_barang', key: 'nama_barang', width: 28 },
    { header: 'kategori', key: 'kategori', width: 14 },
    { header: 'merk', key: 'merk', width: 16 },
    { header: 'tipe_model', key: 'tipe_model', width: 22 },
    { header: 'nomor_seri', key: 'nomor_seri', width: 20 },
    { header: 'jumlah', key: 'jumlah', width: 10 },
    { header: 'jumlah_rusak_ringan', key: 'jumlah_rusak_ringan', width: 20 },
    { header: 'jumlah_rusak_berat', key: 'jumlah_rusak_berat', width: 19 },
    { header: 'ruangan', key: 'ruangan', width: 16 },
    { header: 'penanggung_jawab', key: 'penanggung_jawab', width: 22 },
    { header: 'tahun_perolehan', key: 'tahun_perolehan', width: 16 },
    { header: 'tanggal_perolehan', key: 'tanggal_perolehan', width: 18 },
    { header: 'sumber_dana', key: 'sumber_dana', width: 15 },
    { header: 'nilai_perolehan', key: 'nilai_perolehan', width: 18 },
    { header: 'kepemilikan', key: 'kepemilikan', width: 18 },
    { header: 'mode_pelacakan', key: 'mode_pelacakan', width: 16 },
    { header: 'status_fisik', key: 'status_fisik', width: 14 },
    { header: 'status_inventaris', key: 'status_inventaris', width: 18 },
    { header: 'keterangan', key: 'keterangan', width: 32 },
  ];
  styleHeaderRow(sheet.getRow(1));
  for (const i of db.inventaris) {
    const kat = db.kategori.find((k) => k.id === i.kategori_id)?.kode_kategori || '';
    const room = db.ruangan.find((r) => r.id === i.ruangan_id)?.kode_ruangan || '';
    const sd = db.sumber_dana.find((s) => s.id === i.sumber_dana_id)?.kode_sumber_dana || '';
    const kp = db.kepemilikan.find((k) => k.id === i.kepemilikan_id)?.nama_kepemilikan || '';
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
      keterangan: safeExcelCell(i.keterangan),
    });
  }
  return {
    filename: `simsar-inventaris-${todayDate()}.xlsx`,
    buffer: Buffer.from(await wb.xlsx.writeBuffer()),
  };
}
