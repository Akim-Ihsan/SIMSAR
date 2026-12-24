import JsBarcode from 'jsbarcode';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFAULT_SCHOOL_PROFILE,
  formatDateId,
  formatRupiah,
  type BeritaAcara,
  type BootstrapSnapshot,
  type Inventaris,
  type InventarisRiwayat,
  type InventarisUnit,
  type Ruangan,
  type SchoolProfile,
} from '../types/simsar';

let cachedLogoDataUrl: string | null = null;

async function getJatimLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const resp = await fetch('/images/logo-jatim.png');
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : null;
        if (res) cachedLogoDataUrl = res;
        resolve(res);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function isEmbeddedIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function resolveProfile(profile?: SchoolProfile): SchoolProfile {
  return { ...DEFAULT_SCHOOL_PROFILE, ...(profile || {}) };
}

function formatSignName(name: string): string {
  return name.trim() || '( __________________________ )';
}

function formatSignNip(nip: string): string {
  return nip.trim() ? `NIP. ${nip.trim()}` : 'NIP. ________________________';
}

function drawKopSurat(
  doc: jsPDF,
  logoDataUrl: string | null,
  marginX: number,
  startY: number,
  compact = false,
  profile?: SchoolProfile
): number {
  const p = resolveProfile(profile);
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - marginX * 2;
  const centerX = pageWidth / 2;

  const logoW = compact ? 15 : 21;
  const logoH = compact ? 19 : 26;
  const logoX = marginX + (compact ? 2 : 6);
  const logoY = startY;

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', logoX, logoY, logoW, logoH);
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont('times', 'normal');
  doc.setFontSize(compact ? 10 : 12.5);
  doc.text(p.instansi_baris_1.toUpperCase(), centerX, startY + (compact ? 4.5 : 5.5), {
    align: 'center',
  });

  if (p.instansi_baris_2) {
    doc.setFontSize(compact ? 10 : 12);
    doc.text(p.instansi_baris_2.toUpperCase(), centerX, startY + (compact ? 9 : 11), {
      align: 'center',
    });
  }

  doc.setFont('times', 'bold');
  doc.setFontSize(compact ? 13 : 16.5);
  doc.text(p.nama_sekolah.toUpperCase(), centerX, startY + (compact ? 14 : 17.5), {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(compact ? 7.5 : 9);
  if (p.alamat) {
    doc.text(p.alamat, centerX, startY + (compact ? 18 : 22), { align: 'center' });
  }
  if (p.kontak) {
    doc.setFontSize(compact ? 7 : 8.2);
    doc.text(p.kontak, centerX, startY + (compact ? 21.3 : 25.8), { align: 'center' });
  }

  // Double horizontal rule (garis tebal-tipis)
  const ruleY = startY + (compact ? 23.5 : 28.5);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.9);
  doc.line(marginX, ruleY, marginX + contentWidth, ruleY);
  doc.setLineWidth(0.3);
  doc.line(marginX, ruleY + 1.2, marginX + contentWidth, ruleY + 1.2);

  return ruleY + (compact ? 5.5 : 7.5);
}

function getFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return last?.finalY ?? fallback;
}

function drawSignatures(
  doc: jsPDF,
  marginX: number,
  y: number,
  leftTitle: string[],
  leftName: string,
  leftSub: string,
  rightTitle: string[],
  rightName: string,
  rightSub: string
): void {
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  const colW = (pageWidth - marginX * 2) / 2;
  const leftCenter = marginX + colW * 0.5;
  const rightCenter = marginX + colW * 1.5;

  let currY = y;
  if (currY + 42 > pageHeight - 10) {
    doc.addPage();
    currY = 20;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);

  leftTitle.forEach((line, idx) => {
    doc.text(line, leftCenter, currY + idx * 4.5, { align: 'center' });
  });
  rightTitle.forEach((line, idx) => {
    doc.text(line, rightCenter, currY + idx * 4.5, { align: 'center' });
  });

  const signY = currY + Math.max(leftTitle.length, rightTitle.length) * 4.5 + 18;
  doc.setFont('helvetica', 'bold');
  doc.text(leftName, leftCenter, signY, { align: 'center' });
  doc.text(rightName, rightCenter, signY, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(leftSub, leftCenter, signY + 4.5, { align: 'center' });
  doc.text(rightSub, rightCenter, signY + 4.5, { align: 'center' });
}

export interface LaporanRekap {
  totalUnit: number;
  baik: number;
  rr: number;
  rb: number;
  hilang: number;
  nilai: number;
}

export async function downloadLaporanPdf(
  snapshot: BootstrapSnapshot,
  rows: Inventaris[],
  rekap: LaporanRekap,
  filterInfo?: string
): Promise<string> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logo = await getJatimLogoDataUrl();
  const marginX = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const todayStr = formatDateId(new Date().toISOString());

  const p = resolveProfile(snapshot.school_profile);
  let y = drawKopSurat(doc, logo, marginX, 10, false, p);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('LAPORAN REKAPITULASI INVENTARIS SARANA DAN PRASARANA', pageWidth / 2, y + 1, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Dicetak tanggal ${todayStr}${filterInfo ? `  ·  ${filterInfo}` : ''}`,
    pageWidth / 2,
    y + 5.8,
    { align: 'center' }
  );

  // Summary strip
  autoTable(doc, {
    startY: y + 9,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      halign: 'center',
      cellPadding: 2.5,
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [30, 41, 59],
      fontStyle: 'bold',
      fontSize: 8,
    },
    head: [['Total Jenis', 'Total Unit', 'Baik', 'Rusak Ringan', 'Rusak Berat', 'Hilang', 'Total Nilai Perolehan']],
    body: [
      [
        String(rows.length),
        rekap.totalUnit.toLocaleString('id-ID'),
        rekap.baik.toLocaleString('id-ID'),
        rekap.rr.toLocaleString('id-ID'),
        rekap.rb.toLocaleString('id-ID'),
        rekap.hilang.toLocaleString('id-ID'),
        formatRupiah(rekap.nilai),
      ],
    ],
  });

  // Main data table
  autoTable(doc, {
    startY: getFinalY(doc, y + 26) + 5,
    margin: { left: marginX, right: marginX, bottom: 16 },
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [43, 20, 99],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 28, font: 'courier' },
      5: { halign: 'right', cellWidth: 12 },
      6: { halign: 'right', cellWidth: 12 },
      7: { halign: 'right', cellWidth: 12 },
      8: { halign: 'right', cellWidth: 12 },
      10: { halign: 'center', cellWidth: 13 },
      11: { halign: 'right', cellWidth: 29 },
    },
    head: [[
      'No',
      'Kode',
      'Nama Barang',
      'Kategori',
      'Ruangan',
      'Jml',
      'Baik',
      'RR',
      'RB',
      'Kondisi',
      'Tahun',
      'Nilai Perolehan',
    ]],
    body:
      rows.length === 0
        ? [['', '', 'Tidak ada data inventaris sesuai filter laporan.', '', '', '', '', '', '', '', '', '']]
        : rows.map((item, idx) => [
            String(idx + 1),
            item.kode_inventaris,
            item.nama_barang,
            snapshot.kategori.find((k) => k.id === item.kategori_id)?.nama_kategori || '-',
            snapshot.ruangan.find((r) => r.id === item.ruangan_id)?.nama_ruangan || '-',
            String(item.jumlah),
            String(item.jumlah_baik),
            String(item.jumlah_rusak_ringan),
            String(item.jumlah_rusak_berat),
            item.kondisi,
            String(item.tahun_perolehan),
            formatRupiah(item.nilai_perolehan),
          ]),
  });

  drawSignatures(
    doc,
    marginX,
    getFinalY(doc, 100) + 12,
    ['Mengetahui,', `Kepala ${p.nama_sekolah}`],
    formatSignName(p.kepala_sekolah_nama),
    formatSignNip(p.kepala_sekolah_nip),
    [`${p.kota_dokumen || 'Geger'}, ${todayStr}`, 'Pengurus Barang / Sarpras'],
    formatSignName(p.pengurus_barang_nama),
    formatSignNip(p.pengurus_barang_nip)
  );

  // Page numbering footer
  const totalPages = doc.getNumberOfPages();
  for (let pIdx = 1; pIdx <= totalPages; pIdx++) {
    doc.setPage(pIdx);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SIMSAR ${p.nama_sekolah}  ·  Halaman ${pIdx} dari ${totalPages}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 7,
      { align: 'center' }
    );
  }

  const filename = `laporan-inventaris-smkn1geger-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}

export async function downloadBastPdf(
  snapshot: BootstrapSnapshot,
  bast: BeritaAcara
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logo = await getJatimLogoDataUrl();
  const marginX = 18;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - marginX * 2;
  const details = snapshot.berita_acara_detail.filter((d) => d.berita_acara_id === bast.id);
  const roomDest = snapshot.ruangan.find((r) => r.id === bast.ruangan_tujuan_id);

  let y = drawKopSurat(doc, logo, marginX, 12, false, snapshot.school_profile);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('BERITA ACARA SERAH TERIMA INVENTARIS', pageWidth / 2, y + 3, { align: 'center' });
  const titleW = doc.getTextWidth('BERITA ACARA SERAH TERIMA INVENTARIS');
  doc.setLineWidth(0.35);
  doc.line(pageWidth / 2 - titleW / 2, y + 4.2, pageWidth / 2 + titleW / 2, y + 4.2);

  doc.setFont('courier', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Nomor: ${bast.nomor_ba}`, pageWidth / 2, y + 9, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  const intro = `Pada tanggal ${formatDateId(bast.tanggal)}, kami yang bertanda tangan di bawah ini telah melaksanakan ${bast.jenis_serah_terima} sarana dan prasarana sekolah${roomDest ? ` menuju ${roomDest.nama_ruangan}` : ''} dengan rincian sebagai berikut:`;
  const introLines = doc.splitTextToSize(intro, contentWidth) as string[];
  doc.text(introLines, marginX, y + 18);
  y = y + 18 + introLines.length * 5 + 3;

  // Parties box
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 2, textColor: [15, 23, 42] },
    body: [
      [
        { content: 'PIHAK PERTAMA (MENYERAHKAN)', styles: { fontStyle: 'bold', textColor: [71, 85, 105], fontSize: 7.5 } },
        { content: 'PIHAK KEDUA (MENERIMA)', styles: { fontStyle: 'bold', textColor: [71, 85, 105], fontSize: 7.5 } },
      ],
      [
        { content: bast.pihak_pertama_nama, styles: { fontStyle: 'bold', fontSize: 10 } },
        { content: bast.pihak_kedua_nama, styles: { fontStyle: 'bold', fontSize: 10 } },
      ],
      [bast.pihak_pertama_jabatan, bast.pihak_kedua_jabatan],
    ],
  });

  // Items table
  autoTable(doc, {
    startY: getFinalY(doc, y + 20) + 5,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.8,
      cellPadding: 2.8,
      lineColor: [100, 116, 139],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 34, font: 'courier' },
      3: { halign: 'center', cellWidth: 18 },
      4: { cellWidth: 28 },
    },
    head: [['No', 'Kode', 'Nama Barang', 'Jumlah', 'Kondisi']],
    body: details.map((d, idx) => {
      const item = snapshot.inventaris.find((i) => i.id === d.inventaris_id);
      return [
        String(idx + 1),
        item?.kode_inventaris || '-',
        item?.nama_barang || '-',
        String(d.jumlah),
        d.kondisi,
      ];
    }),
  });

  let afterY = getFinalY(doc, 120) + 6;
  if (bast.keterangan) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.8);
    const noteLines = doc.splitTextToSize(`Catatan: ${bast.keterangan}`, contentWidth) as string[];
    doc.text(noteLines, marginX, afterY);
    afterY += noteLines.length * 4.5 + 4;
  }

  drawSignatures(
    doc,
    marginX,
    afterY + 8,
    ['Pihak Pertama,'],
    bast.pihak_pertama_nama,
    bast.pihak_pertama_jabatan,
    ['Pihak Kedua,'],
    bast.pihak_kedua_nama,
    bast.pihak_kedua_jabatan
  );

  const safeNo = bast.nomor_ba.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `BAST-${safeNo}.pdf`;
  doc.save(filename);
  return filename;
}

export async function downloadRiwayatPdf(
  snapshot: BootstrapSnapshot,
  rows: InventarisRiwayat[]
): Promise<string> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logo = await getJatimLogoDataUrl();
  const marginX = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const todayStr = formatDateId(new Date().toISOString());

  const y = drawKopSurat(doc, logo, marginX, 10, false, snapshot.school_profile);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('RIWAYAT AUDIT & MUTASI INVENTARIS', pageWidth / 2, y + 1, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Dicetak tanggal ${todayStr}  ·  ${rows.length} transaksi`, pageWidth / 2, y + 5.8, {
    align: 'center',
  });

  autoTable(doc, {
    startY: y + 10,
    margin: { left: marginX, right: marginX, bottom: 14 },
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [43, 20, 99],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 23 },
      5: { halign: 'right', cellWidth: 12 },
    },
    head: [['Tanggal', 'Kode & Barang', 'Transaksi', 'Lokasi Lama -> Baru', 'PJ Lama -> Baru', 'Jml', 'Keterangan']],
    body: rows.map((r) => {
      const item = snapshot.inventaris.find((i) => i.id === r.inventaris_id);
      const rOld = snapshot.ruangan.find((x) => x.id === r.ruangan_lama_id)?.nama_ruangan || '-';
      const rNew = snapshot.ruangan.find((x) => x.id === r.ruangan_baru_id)?.nama_ruangan || '-';
      return [
        formatDateId(r.tanggal),
        `${item?.kode_inventaris || ''}\n${item?.nama_barang || '-'}`,
        r.jenis_transaksi,
        `${rOld} -> ${rNew}`,
        `${r.pj_lama} -> ${r.pj_baru}`,
        String(r.jumlah),
        r.keterangan || '-',
      ];
    }),
  });

  const filename = `riwayat-mutasi-smkn1geger-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}

function renderBarcodeCanvas(value: string): string | null {
  try {
    const canvas = document.createElement('canvas');
    JsBarcode(canvas, value, {
      format: 'CODE128',
      lineColor: '#0f172a',
      background: '#ffffff',
      width: 2.2,
      height: 52,
      displayValue: true,
      font: 'monospace',
      fontSize: 13,
      margin: 4,
      textMargin: 3,
    });
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function downloadBarcodePdf(
  snapshot: BootstrapSnapshot,
  units: InventarisUnit[],
  cols: 3 | 4
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logo = await getJatimLogoDataUrl();
  const marginX = 12;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const usableW = pageWidth - marginX * 2;
  const gap = 3;
  const cardW = (usableW - gap * (cols - 1)) / cols;
  const cardH = cols === 4 ? 27 : 31;

  let y = drawKopSurat(doc, logo, marginX, 10, true, snapshot.school_profile);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`DAFTAR LABEL BARCODE INVENTARIS (${units.length} LABEL)`, pageWidth / 2, y + 1, {
    align: 'center',
  });
  y += 5;

  let col = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (y + cardH > pageHeight - 10) {
      doc.addPage();
      y = 12;
      col = 0;
    }
    const x = marginX + col * (cardW + gap);
    const parent = snapshot.inventaris.find((item) => item.id === u.inventaris_id);
    const room = snapshot.ruangan.find((r) => r.id === u.ruangan_id);

    // Card outline
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, cardW, cardH, 1.5, 1.5);

    // Header bar
    doc.setFillColor(43, 20, 99);
    doc.rect(x, y, cardW, 5.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.text('SMKN 1 GEGER', x + 2, y + 3.6);
    doc.setFont('courier', 'bold');
    doc.text(room?.kode_ruangan || '-', x + cardW - 2, y + 3.6, { align: 'right' });

    // Item name
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    const title = (parent?.nama_barang || 'Barang Inventaris').slice(0, cols === 4 ? 22 : 30);
    doc.text(title, x + cardW / 2, y + 8.8, { align: 'center' });

    // Barcode image
    const barcodeUrl = renderBarcodeCanvas(u.kode_barcode);
    if (barcodeUrl) {
      doc.addImage(barcodeUrl, 'PNG', x + 2.5, y + 10, cardW - 5, cardH - 15.5);
    }

    // Footer unit info
    doc.setFont('courier', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Unit #${u.nomor_urut} · ${parent?.tahun_perolehan || ''}`, x + cardW / 2, y + cardH - 2, {
      align: 'center',
    });

    col += 1;
    if (col >= cols) {
      col = 0;
      y += cardH + gap;
    }
  }

  const filename = `label-barcode-smkn1geger-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}

export async function downloadDirPdf(
  snapshot: BootstrapSnapshot,
  room: Ruangan
): Promise<string> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logo = await getJatimLogoDataUrl();
  const p = resolveProfile(snapshot.school_profile);
  const marginX = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const todayStr = formatDateId(new Date().toISOString());

  const items = snapshot.inventaris.filter((i) => i.ruangan_id === room.id);
  const totalUnit = items.reduce((s, i) => s + i.jumlah, 0);
  const totalBaik = items.reduce((s, i) => s + i.jumlah_baik, 0);
  const totalRr = items.reduce((s, i) => s + i.jumlah_rusak_ringan, 0);
  const totalRb = items.reduce((s, i) => s + i.jumlah_rusak_berat, 0);

  let y = drawKopSurat(doc, logo, marginX, 10, false, p);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text('DAFTAR INVENTARIS RUANGAN (DIR)', pageWidth / 2, y + 1.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${p.nama_sekolah}  ·  Dicetak tanggal ${todayStr}`, pageWidth / 2, y + 6, {
    align: 'center',
  });

  // Room identity box
  autoTable(doc, {
    startY: y + 9,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.3,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
    },
    body: [
      [
        { content: 'Nama Ruangan', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 34 } },
        { content: `${room.nama_ruangan} (${room.kode_ruangan})`, styles: { fontStyle: 'bold' } },
        { content: 'Gedung / Unit', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 30 } },
        { content: [room.gedung, room.unit].filter(Boolean).join(' · ') || '-' },
      ],
      [
        { content: 'Penanggung Jawab', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: room.penanggung_jawab || '-' },
        { content: 'Ringkasan Unit', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: `${items.length} jenis · ${totalUnit} unit (B: ${totalBaik} · RR: ${totalRr} · RB: ${totalRb})` },
      ],
    ],
  });

  autoTable(doc, {
    startY: getFinalY(doc, y + 25) + 4.5,
    margin: { left: marginX, right: marginX, bottom: 18 },
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.1,
      lineColor: [148, 163, 184],
      lineWidth: 0.22,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [43, 20, 99],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 26, font: 'courier' },
      5: { halign: 'center', cellWidth: 12 },
      6: { halign: 'center', cellWidth: 11 },
      7: { halign: 'center', cellWidth: 10 },
      8: { halign: 'center', cellWidth: 10 },
      9: { halign: 'center', cellWidth: 10 },
      10: { cellWidth: 38, font: 'courier', fontSize: 7 },
    },
    head: [[
      'No',
      'Kode Barang',
      'Nama Barang',
      'Kategori',
      'Merk / Tipe',
      'Tahun',
      'Jml',
      'B',
      'RR',
      'RB',
      'Kode Barcode / Keterangan',
    ]],
    body:
      items.length === 0
        ? [['', '', 'Belum ada barang inventaris tercatat di ruangan ini.', '', '', '', '', '', '', '', '']]
        : items.map((item, idx) => {
            const units = snapshot.inventaris_unit.filter((u) => u.inventaris_id === item.id);
            const firstBc = units[0]?.kode_barcode || '';
            const lastBc = units.length > 1 ? units[units.length - 1]?.kode_barcode : '';
            const bcText = firstBc
              ? lastBc && lastBc !== firstBc
                ? `${firstBc}\ns.d. ${lastBc}`
                : firstBc
              : item.keterangan || '-';
            const merkTipe = [item.merk, item.tipe_model].filter(Boolean).join(' ') || '-';
            const kat = snapshot.kategori.find((k) => k.id === item.kategori_id)?.nama_kategori || '-';
            return [
              String(idx + 1),
              item.kode_inventaris,
              item.nama_barang,
              kat,
              merkTipe,
              String(item.tahun_perolehan),
              String(item.jumlah),
              String(item.jumlah_baik),
              String(item.jumlah_rusak_ringan),
              String(item.jumlah_rusak_berat),
              bcText,
            ];
          }),
  });

  let afterY = getFinalY(doc, 100) + 4;
  if (p.catatan_kaki_dir) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const lines = doc.splitTextToSize(`Catatan: ${p.catatan_kaki_dir}`, pageWidth - marginX * 2) as string[];
    doc.text(lines, marginX, afterY + 2);
    afterY += lines.length * 3.8 + 4;
  }

  // 3-column signature block (Kepala Sekolah · Waka Sarpras / Pengurus Barang · PJ Ruangan)
  let signY = afterY + 5;
  if (signY + 38 > pageHeight - 10) {
    doc.addPage();
    signY = 22;
  }
  const colW = (pageWidth - marginX * 2) / 3;
  const cols = [
    {
      title: ['Mengetahui,', `Kepala ${p.nama_sekolah}`],
      name: formatSignName(p.kepala_sekolah_nama),
      sub: formatSignNip(p.kepala_sekolah_nip),
    },
    {
      title: ['Waka Sarpras / Pengurus Barang,', p.nama_sekolah],
      name: formatSignName(p.waka_sarpras_nama || p.pengurus_barang_nama),
      sub: formatSignNip(p.waka_sarpras_nama ? p.waka_sarpras_nip : p.pengurus_barang_nip),
    },
    {
      title: [`${p.kota_dokumen || 'Geger'}, ${todayStr}`, 'Penanggung Jawab Ruangan'],
      name: formatSignName(room.penanggung_jawab),
      sub: 'NIP. ________________________',
    },
  ];
  cols.forEach((col, i) => {
    const cx = marginX + colW * (i + 0.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    col.title.forEach((line, idx) => {
      doc.text(line, cx, signY + idx * 4.2, { align: 'center' });
    });
    const nameY = signY + 24;
    doc.setFont('helvetica', 'bold');
    doc.text(col.name, cx, nameY, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(col.sub, cx, nameY + 4.2, { align: 'center' });
  });

  const totalPages = doc.getNumberOfPages();
  for (let pIdx = 1; pIdx <= totalPages; pIdx++) {
    doc.setPage(pIdx);
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `DIR ${room.kode_ruangan} — ${room.nama_ruangan}  ·  SIMSAR ${p.nama_sekolah}  ·  Halaman ${pIdx} dari ${totalPages}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  const safeCode = room.kode_ruangan.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `DIR-${safeCode}-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}
