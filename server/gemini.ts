import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { Kategori } from '../src/types/simsar.ts';

const scannedItemSchema = z.object({
  nama_barang: z.string().default(''),
  kategori_kode: z.string().default('LAIN'),
  merk: z.string().default(''),
  tipe_model: z.string().default(''),
  nomor_seri: z.string().default(''),
  jumlah: z.number().int().min(1).max(10000).default(1),
  harga_total: z.number().min(0).default(0),
  catatan: z.string().default(''),
});

export const scanNotaResultSchema = z.object({
  toko: z.string().default(''),
  tanggal_pembelian: z.string().default(''),
  nomor_nota: z.string().default(''),
  catatan_umum: z.string().default(''),
  items: z.array(scannedItemSchema).default([]),
});

export type ScanNotaResult = z.infer<typeof scanNotaResultSchema>;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Fitur Scan Nota memerlukan GEMINI_API_KEY pada file .env di server. Tambahkan kunci tersebut di /var/www/simsar-app/.env lalu restart layanan simsar (atau isi data barang secara manual di bawah).'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export type ReceiptMimeType = 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';

export async function analyzeReceiptImage(
  mimeType: ReceiptMimeType,
  base64Data: string,
  kategoriList: Kategori[]
): Promise<ScanNotaResult> {
  const ai = getClient();
  const isPdf = mimeType === 'application/pdf';

  const kategoriGuide = kategoriList
    .filter((k) => k.aktif)
    .map((k) => `${k.kode_kategori}: ${k.nama_kategori}`)
    .join('\n');

  const systemInstruction = `Anda adalah asisten ekstraksi data nota/faktur pengadaan sarana dan prasarana sekolah Indonesia (SMK Negeri 1 Geger).
Tugas: baca foto atau dokumen PDF nota, kuitansi, faktur, e-receipt, atau invoice (ketik, tulisan tangan, maupun PDF multi-halaman) dan ekstrak seluruh barang inventaris secara akurat.

Aturan ketat:
- Jangan mengarang nilai yang tidak terbaca; isi string kosong "" jika tidak tertera.
- Jika dokumen PDF memiliki lebih dari satu halaman, ekstrak seluruh baris barang dari semua halaman tanpa menduplikasi baris subtotal, total akhir, ongkir, atau pajak (PPN/PPh) sebagai barang inventaris.
- Pisahkan setiap baris barang yang berbeda ke dalam array "items".
- "harga_total" adalah total harga per baris barang dalam angka Rupiah bulat (tanpa "Rp", titik, atau koma). Jika hanya tertera harga satuan dan jumlah, kalikan menjadi total baris.
- "tanggal_pembelian" dalam format YYYY-MM-DD (kosongkan "" jika tidak terbaca).
- Pilih "kategori_kode" paling sesuai dari daftar berikut:
${kategoriGuide}
- Gunakan bahasa Indonesia yang rapi.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    input: [
      isPdf
        ? {
            type: 'document',
            mime_type: 'application/pdf',
            data: base64Data,
          }
        : {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
      {
        type: 'text',
        text: isPdf
          ? 'Ekstrak informasi toko, tanggal, nomor nota/faktur, dan seluruh daftar barang dari semua halaman dokumen PDF ini beserta jumlah, harga total baris, merk, tipe/model, nomor seri (bila ada), dan kategori kode terbaik.'
          : 'Ekstrak informasi toko, tanggal, nomor nota, dan seluruh daftar barang beserta jumlah, harga total baris, merk, tipe/model, nomor seri (bila ada), dan kategori kode terbaik dari foto nota ini.',
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          toko: { type: 'string', description: 'Nama toko/vendor penerbit nota.' },
          tanggal_pembelian: { type: 'string', description: 'Format YYYY-MM-DD atau string kosong.' },
          nomor_nota: { type: 'string', description: 'Nomor invoice/faktur/nota bila ada.' },
          catatan_umum: { type: 'string', description: 'Catatan singkat jika ada bagian yang buram/perlu dicek.' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                nama_barang: { type: 'string' },
                kategori_kode: { type: 'string' },
                merk: { type: 'string' },
                tipe_model: { type: 'string' },
                nomor_seri: { type: 'string' },
                jumlah: { type: 'integer' },
                harga_total: { type: 'number' },
                catatan: { type: 'string' },
              },
              required: ['nama_barang', 'kategori_kode', 'jumlah', 'harga_total'],
            },
          },
        },
        required: ['toko', 'tanggal_pembelian', 'nomor_nota', 'items'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Model tidak mengembalikan hasil pembacaan nota.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error('Format hasil pembacaan nota tidak valid. Coba foto atau dokumen PDF yang lebih jelas.');
  }

  const validated = scanNotaResultSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error('Struktur data hasil scan nota tidak sesuai.');
  }

  // Normalize values safely
  return {
    ...validated.data,
    items: validated.data.items
      .filter((item) => item.nama_barang.trim().length > 0)
      .map((item) => ({
        ...item,
        nama_barang: item.nama_barang.trim().slice(0, 250),
        kategori_kode: item.kategori_kode.trim().toUpperCase(),
        merk: item.merk.trim().slice(0, 120),
        tipe_model: item.tipe_model.trim().slice(0, 250),
        nomor_seri: item.nomor_seri.trim().slice(0, 150),
        jumlah: Math.max(1, Math.min(10000, Math.floor(item.jumlah || 1))),
        harga_total: Math.max(0, Math.round(item.harga_total || 0)),
        catatan: item.catatan.trim().slice(0, 300),
      })),
  };
}
