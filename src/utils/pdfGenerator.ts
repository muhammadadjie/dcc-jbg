import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DccTask } from '../types';

export function generateDccTaReportPdf(tasks: DccTask[], title: string = 'Laporan DCC Technical Audit Hub Jombang') {
  const doc = new jsPDF('landscape', 'pt', 'a4');
  const now = new Date();
  const dateStr = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Calculate statistics
  const total = tasks.length;
  const screened = tasks.filter((t) => t.status === 'Sudah').length;
  const matched = tasks.filter((t) => (t.slocMatchStatus === 'Match' || t.condition === 'Match') && t.status === 'Sudah').length;
  const unmatch = tasks.filter((t) => (t.slocMatchStatus === 'Unmatch' || t.condition === 'Unmatch') && t.status === 'Sudah').length;
  const badStock = tasks.filter((t) => t.msltcStatus === 'SKU Bad').length;
  const surplus = tasks.filter((t) => t.variance && t.variance > 0).length;
  const minus = tasks.filter((t) => t.variance && t.variance < 0).length;
  const approved = tasks.filter((t) => t.taStatus === 'Approved').length;
  const accuracy = screened > 0 ? Math.round((matched / screened) * 100) : 0;

  // Header Banner
  doc.setFillColor(30, 58, 138); // Blue 900
  doc.rect(0, 0, 842, 55, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('DCC TECHNICAL AUDIT & SLOC ENFORCEMENT REPORT - HUB JOMBANG', 40, 32);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('STANDARD OPERASIONAL VERSI 2.0 & MSLTC INVENTORY RECONCILIATION', 40, 46);
  doc.text(`Dicetak: ${dateStr}`, 600, 38);

  // Metadata Box
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, 70, 762, 50, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.text('Batch / Judul:', 50, 88);
  doc.setFont('helvetica', 'normal');
  doc.text(title, 130, 88);

  doc.setFont('helvetica', 'bold');
  doc.text('Total SKU:', 50, 105);
  doc.setFont('helvetica', 'normal');
  doc.text(`${total} SKU (${screened} Selesai / ${total - screened} Belum)`, 110, 105);

  doc.setFont('helvetica', 'bold');
  doc.text('Akurasi SLOC:', 310, 88);
  doc.setFont('helvetica', 'normal');
  doc.text(`${accuracy}% (${matched} Match / ${unmatch} Unmatch)`, 385, 88);

  doc.setFont('helvetica', 'bold');
  doc.text('Kondisi Barang:', 310, 105);
  doc.setFont('helvetica', 'normal');
  doc.text(`Surplus: ${surplus} | Minus: ${minus} | Bad Stock: ${badStock}`, 395, 105);

  doc.setFont('helvetica', 'bold');
  doc.text('Approval TA MSLTC:', 590, 88);
  doc.setFont('helvetica', 'normal');
  doc.text(`${approved} Approved / ${total - approved} Pending`, 695, 88);

  doc.setFont('helvetica', 'bold');
  doc.text('Lokasi Hub:', 590, 105);
  doc.setFont('helvetica', 'normal');
  doc.text('Hub Jombang (JBG) - DCC Strict', 655, 105);

  // Table Data
  const tableData = tasks.map((t, idx) => {
    const isDone = t.status === 'Sudah';
    const varianceStr = isDone && t.variance !== null && t.variance !== undefined
      ? (t.variance > 0 ? `+${t.variance}` : `${t.variance}`)
      : '-';

    const slocStatus = t.slocMatchStatus || (t.condition === 'Unmatch' ? 'Unmatch' : isDone ? 'Match' : 'Belum');
    const reasonDetail = t.unmatchReason || t.badStockReason || t.notes || '-';

    return [
      idx + 1,
      t.sku,
      t.productName || '-',
      t.sloc,
      t.systemQty,
      isDone ? t.actualQty ?? 0 : '-',
      varianceStr,
      slocStatus,
      t.msltcStatus || 'SKU Aman',
      t.taStatus || 'Pending',
      t.workerName || t.screenedByName || '-',
      reasonDetail
    ];
  });

  autoTable(doc, {
    startY: 130,
    head: [[
      'No',
      'SKU',
      'Nama Barang',
      'SLOC',
      'Sys',
      'Act',
      'Selisih',
      'SLOC Status',
      'MSLTC Status',
      'Status TA',
      'Petugas',
      'Reason & Alasan Temuan'
    ]],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 4,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 25, halign: 'center' },
      1: { cellWidth: 65, fontStyle: 'bold' },
      2: { cellWidth: 105 },
      3: { cellWidth: 65, halign: 'center' },
      4: { cellWidth: 35, halign: 'right' },
      5: { cellWidth: 35, halign: 'right' },
      6: { cellWidth: 35, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 55, halign: 'center' },
      8: { cellWidth: 60, halign: 'center' },
      9: { cellWidth: 55, halign: 'center' },
      10: { cellWidth: 65 },
      11: { cellWidth: 'auto' },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === 6) {
          const val = data.cell.text[0];
          if (val && val.startsWith('+')) data.cell.styles.textColor = [37, 99, 235];
          else if (val && val.startsWith('-')) data.cell.styles.textColor = [220, 38, 38];
          else if (val === '0') data.cell.styles.textColor = [22, 163, 74];
        }
        if (data.column.index === 7) {
          const status = data.cell.text[0];
          if (status === 'Match') data.cell.styles.textColor = [22, 163, 74];
          if (status === 'Unmatch') data.cell.styles.textColor = [220, 38, 38];
        }
        if (data.column.index === 8) {
          const msltc = data.cell.text[0];
          if (msltc === 'SKU Bad') data.cell.styles.textColor = [220, 38, 38];
        }
      }
    },
  });

  // Footer 4 Signatures
  const finalY = (doc as any).lastAutoTable.finalY + 25;
  const pageHeight = doc.internal.pageSize.height;

  if (finalY > pageHeight - 110) {
    doc.addPage();
  }

  const signY = finalY > pageHeight - 110 ? 50 : finalY;

  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);

  const col1 = 40;
  const col2 = 230;
  const col3 = 420;
  const col4 = 610;

  doc.text('Disiapkan Oleh (Stockkeeper)', col1, signY);
  doc.text('Screening Lapangan Hub JBG', col1, signY + 10);
  doc.line(col1, signY + 55, col1 + 140, signY + 55);
  doc.text('( ........................................ )', col1 + 10, signY + 68);

  doc.text('Diperiksa Oleh (IC & QA Hub)', col2, signY);
  doc.text('Kepatuhan Mutu & SLOC V2', col2, signY + 10);
  doc.line(col2, signY + 55, col2 + 140, signY + 55);
  doc.text('( ........................................ )', col2 + 10, signY + 68);

  doc.text('Diverifikasi Oleh (Team Leader)', col3, signY);
  doc.text('Koordinator Operasional Hub', col3, signY + 10);
  doc.line(col3, signY + 55, col3 + 140, signY + 55);
  doc.text('( ........................................ )', col3 + 10, signY + 68);

  doc.text('Disetujui Oleh (Technical Audit)', col4, signY);
  doc.text('Auditor DCC MSLTC', col4, signY + 10);
  doc.line(col4, signY + 55, col4 + 140, signY + 55);
  doc.text('( ........................................ )', col4 + 10, signY + 68);

  const fileName = `Laporan_DCC_TA_Hub_JBG_${now.toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
}

export function generateLdpLbhPdf(tasks: DccTask[]) {
  const discrepancyTasks = tasks.filter(
    (t) =>
      t.slocMatchStatus === 'Unmatch' ||
      t.msltcStatus === 'SKU Bad' ||
      t.reportCategory === 'LDP' ||
      t.reportCategory === 'LBH' ||
      (t.variance !== undefined && t.variance !== null && t.variance !== 0)
  );
  const doc = new jsPDF('portrait', 'pt', 'a4');
  const now = new Date();
  const dateStr = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // Header Banner
  doc.setFillColor(185, 28, 28); // Red 700
  doc.rect(0, 0, 595, 60, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('BERITA ACARA UNMATCH SLOC & BAD STOCK (LDP / LBH)', 35, 34);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('STANDAR OPERASIONAL HUB JOMBANG · TECHNICAL AUDIT & DCC MSLTC', 35, 48);

  // Body Narrative
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Pada hari ini, ${dateStr}, berdasarkan hasil screening fisik Stockkeeper dan verifikasi IC/QA Hub, diterbitkan Berita Acara resmi untuk barang-barang yang mengalami Unmatch SLOC (pergeseran rak / label rusak / LDP) dan Bad Stock (rusak / kadaluarsa) dengan rincian:`,
    35,
    85,
    { maxWidth: 525 }
  );

  const tableData = discrepancyTasks.map((t, idx) => [
    idx + 1,
    t.sku,
    t.productName || '-',
    t.sloc,
    t.systemQty,
    t.actualQty ?? 0,
    t.variance ? (t.variance > 0 ? `+${t.variance}` : `${t.variance}`) : '-',
    t.slocMatchStatus || (t.condition === 'Unmatch' ? 'Unmatch' : 'Match'),
    t.unmatchReason || t.badStockReason || t.notes || 'Investigasi'
  ]);

  autoTable(doc, {
    startY: 125,
    head: [[
      'No',
      'SKU',
      'Nama Barang',
      'SLOC',
      'Sys',
      'Act',
      'Selisih',
      'Status',
      'Reason & Kronologi Temuan'
    ]],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 4,
    },
    headStyles: {
      fillColor: [185, 28, 28],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 20, halign: 'center' },
      1: { cellWidth: 55, fontStyle: 'bold' },
      2: { cellWidth: 85 },
      3: { cellWidth: 55, halign: 'center' },
      4: { cellWidth: 30, halign: 'right' },
      5: { cellWidth: 30, halign: 'right' },
      6: { cellWidth: 35, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 45, halign: 'center' },
      8: { cellWidth: 'auto' },
    },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 30;
  const pageHeight = doc.internal.pageSize.height;

  if (finalY > pageHeight - 120) {
    doc.addPage();
  }

  const signY = finalY > pageHeight - 120 ? 50 : finalY;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('Demikian Berita Acara ini dibuat dengan sebenarnya untuk tindak lanjut SOP DCC Hub Jombang.', 35, signY);

  const col1 = 40;
  const col2 = 175;
  const col3 = 310;
  const col4 = 445;
  const blockY = signY + 25;

  doc.text('Stockkeeper Screening', col1, blockY);
  doc.line(col1, blockY + 50, col1 + 115, blockY + 50);
  doc.text('( ........................... )', col1 + 5, blockY + 62);

  doc.text('IC & QA Hub', col2, blockY);
  doc.line(col2, blockY + 50, col2 + 115, blockY + 50);
  doc.text('( ........................... )', col2 + 5, blockY + 62);

  doc.text('Team Leader Hub', col3, blockY);
  doc.line(col3, blockY + 50, col3 + 115, blockY + 50);
  doc.text('( ........................... )', col3 + 5, blockY + 62);

  doc.text('Technical Audit (TA)', col4, blockY);
  doc.line(col4, blockY + 50, col4 + 115, blockY + 50);
  doc.text('( ........................... )', col4 + 5, blockY + 62);

  doc.save(`Berita_Acara_Unmatch_BadStock_JBG_${now.toISOString().slice(0, 10)}.pdf`);
}
