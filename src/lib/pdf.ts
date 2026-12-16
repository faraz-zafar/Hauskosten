import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import type { ApartmentResult, CalculationResult } from './engine';
import { statementFilename, statementModel, type StatementModel } from './statement';
import type { AppData } from './types';
// Eingebettete Schrift (Roboto, Apache-2.0/OFL): korrekte Breiten für €, ÷, × und − auf allen Geräten (auch iPhone)
import robotoBold from '@expo-google-fonts/roboto/700Bold/Roboto_700Bold.ttf?inline';
import robotoRegular from '@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf?inline';

const FONT = 'Roboto';

function registerFont(doc: jsPDF) {
  const b64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);
  doc.addFileToVFS('Roboto-Regular.ttf', b64(robotoRegular));
  doc.addFont('Roboto-Regular.ttf', FONT, 'normal');
  doc.addFileToVFS('Roboto-Bold.ttf', b64(robotoBold));
  doc.addFont('Roboto-Bold.ttf', FONT, 'bold');
  doc.setFont(FONT, 'normal');
}

const DARK: [number, number, number] = [15, 23, 42];
const GREY: [number, number, number] = [100, 116, 139];
const LIGHT: [number, number, number] = [241, 245, 249];
const RED: [number, number, number] = [194, 65, 12];
const GREEN: [number, number, number] = [21, 128, 61];

export function buildStatementPdf(apt: ApartmentResult, calc: CalculationResult, data: AppData): jsPDF {
  // jsPDF misst geschützte Leerzeichen falsch -> durch normale ersetzen
  const m: StatementModel = JSON.parse(JSON.stringify(statementModel(apt, calc, data)).replace(/\u00a0/g, ' '));
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  registerFont(doc);
  const W = 210;
  const L = 20;
  const R = W - 20;
  doc.setTextColor(...DARK);

  // Absenderzeile + Empfänger (Fensterbereich nach DIN 5008)
  doc.setFont(FONT, 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...GREY);
  doc.text([m.landlord.name, m.landlord.address].filter(Boolean).join(' · '), L, 44);
  doc.setDrawColor(...GREY);
  doc.setLineWidth(0.1);
  doc.line(L, 45, L + 85, 45);
  doc.setTextColor(...DARK);
  doc.setFontSize(10);
  const recipient = [...m.tenantNames, m.objectAddress, m.objectCity].filter(Boolean);
  doc.text(recipient, L, 51);

  // Vermieterblock rechts
  doc.setFontSize(9);
  doc.setFont(FONT, 'bold');
  doc.text(m.landlord.name || 'Vermieter', R, 16, { align: 'right' });
  doc.setFont(FONT, 'normal');
  doc.setTextColor(...GREY);
  const lb = [m.landlord.address, m.landlord.contact].filter(Boolean).flatMap((s) => doc.splitTextToSize(s, 75));
  doc.text(lb, R, 21, { align: 'right' });
  doc.text(`${m.city ? m.city + ', ' : ''}${m.date}`, R, 51, { align: 'right' });

  // Titel
  doc.setTextColor(...DARK);
  doc.setFont(FONT, 'bold');
  doc.setFontSize(17);
  doc.text(m.title, L, 78);
  doc.setFontSize(11);
  doc.setFont(FONT, 'normal');
  doc.text(`Abrechnungsjahr: ${m.year}`, L, 84);

  // Abrechnungsdaten
  autoTable(doc, {
    startY: 88,
    margin: { left: L, right: 20 },
    theme: 'plain',
    styles: { font: FONT, fontSize: 9, cellPadding: { top: 1, bottom: 1, left: 2, right: 2 }, textColor: DARK },
    columnStyles: { 0: { cellWidth: 45, textColor: GREY } },
    body: m.info,
    tableLineColor: [226, 232, 240],
    tableLineWidth: 0.2,
  });

  // Kostenaufstellung
  let y = (doc as any).lastAutoTable.finalY + 7;
  doc.setFont(FONT, 'bold');
  doc.setFontSize(11);
  doc.text('Aufstellung der Betriebskosten', L, y);
  autoTable(doc, {
    startY: y + 3,
    margin: { left: L, right: 20, bottom: 22 },
    theme: 'striped',
    head: [['Kostenart', 'Gesamtkosten', 'Schlüssel', 'Basis gesamt', 'Ihre Basis', 'Ihr Anteil']],
    body: m.rows.map((l) => [l.name, l.total, l.method, l.totalBasis, l.basis, l.share]),
    foot: [[{ content: 'Summe Ihrer Betriebskosten', colSpan: 5 }, m.totalCosts]],
    styles: { font: FONT, fontSize: 8, cellPadding: 1.2, textColor: DARK, overflow: 'linebreak', valign: 'middle' },
    headStyles: { fillColor: DARK, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: LIGHT, textColor: DARK, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 47 },
      1: { halign: 'right', cellWidth: 24 },
      2: { cellWidth: 22 },
      3: { cellWidth: 26 },
      4: { cellWidth: 26 },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (h) => {
      if (h.section === 'head' && (h.column.index === 1 || h.column.index === 5)) h.cell.styles.halign = 'right';
      if (h.section === 'foot' && h.column.index === 5) h.cell.styles.halign = 'right';
      if (h.section === 'foot' && h.column.index === 0) h.cell.styles.halign = 'left';
    },
  });

  // Ergebnis
  y = (doc as any).lastAutoTable.finalY + 8;
  if (y > 250) {
    doc.addPage();
    y = 25;
  }
  doc.setFont(FONT, 'bold');
  doc.setFontSize(11);
  doc.text('Ergebnis', L, y);
  const color = m.kind === 'nachzahlung' ? RED : m.kind === 'guthaben' ? GREEN : DARK;
  autoTable(doc, {
    startY: y + 3,
    margin: { left: L, right: 20 },
    theme: 'plain',
    styles: { font: FONT, fontSize: 10, cellPadding: 1.6, textColor: DARK },
    columnStyles: { 1: { halign: 'right' } },
    body: [
      ['Ihre Betriebskosten gesamt', m.totalCosts],
      [`Geleistete Vorauszahlungen (${m.advanceMonths} Monate)`, `– ${m.advances}`],
      [m.resultLabel, m.balance],
      ...(m.paymentDeadline && m.kind !== 'ausgeglichen'
        ? [[m.kind === 'nachzahlung' ? 'Zahlbar bis' : 'Erstattung bis', m.paymentDeadline]]
        : []),
    ],
    didParseCell: (h) => {
      if (h.row.index === 2) {
        h.cell.styles.fontStyle = 'bold';
        h.cell.styles.fontSize = 11.5;
        h.cell.styles.textColor = color;
        h.cell.styles.fillColor = LIGHT;
      }
    },
    tableLineColor: [226, 232, 240],
    tableLineWidth: 0.2,
  });

  // Zahlungshinweis, Bemerkungen, Unterschrift
  y = (doc as any).lastAutoTable.finalY + 6;
  doc.setFont(FONT, 'normal');
  doc.setFontSize(9);
  const para = (text: string, gap = 2) => {
    const lines = doc.splitTextToSize(text, R - L);
    const lh = doc.getFontSize() * doc.getLineHeightFactor() * 0.3528; // pt -> mm
    if (y + lines.length * lh > 278) {
      doc.addPage();
      y = 25;
    }
    doc.text(lines, L, y);
    y += (lines.length - 1) * lh + 3 + gap;
  };
  para(m.paymentText);
  if (m.notes.trim()) para(`Bemerkungen: ${m.notes}`);

  // Rechenweg im Detail
  y += 3;
  if (y > 250) {
    doc.addPage();
    y = 25;
  }
  doc.setFont(FONT, 'bold');
  doc.setFontSize(11);
  doc.text('So wurde Ihr Anteil berechnet', L, y);
  const detailBody: any[] = [];
  for (const b of m.details) {
    detailBody.push([{ content: b.title, colSpan: 3, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }]);
    for (const l of b.lines) {
      detailBody.push([
        { content: b.lines.length > 1 || l.name !== b.title ? l.name : '', styles: { cellPadding: { top: 1, bottom: 1, left: 4, right: 1 } } },
        l.formula,
        `= ${l.share}`,
      ]);
    }
    if (b.subtotal) detailBody.push([{ content: `Summe ${b.title.replace(/^Total /, '')}`, colSpan: 2, styles: { fontStyle: 'bold' } }, { content: b.subtotal, styles: { fontStyle: 'bold' } }]);
  }
  detailBody.push([{ content: 'Ihre Betriebskosten gesamt', colSpan: 2, styles: { fontStyle: 'bold' } }, { content: m.totalCosts, styles: { fontStyle: 'bold' } }]);
  detailBody.push(['Vorauszahlungen', m.advanceFormula, m.advances]);
  detailBody.push([
    { content: m.resultLabel, styles: { fontStyle: 'bold' } },
    `Kosten − Vorauszahlungen: ${m.resultFormula}`,
    { content: m.balance, styles: { fontStyle: 'bold' } },
  ]);
  autoTable(doc, {
    startY: y + 3,
    margin: { left: L, right: 20, bottom: 22 },
    theme: 'plain',
    body: detailBody,
    styles: { font: FONT, fontSize: 8, cellPadding: 1, textColor: DARK, overflow: 'linebreak', valign: 'top' },
    columnStyles: { 0: { cellWidth: 45 }, 1: { textColor: GREY }, 2: { cellWidth: 26, halign: 'right' } },
    tableLineColor: [226, 232, 240],
    tableLineWidth: 0.2,
  });
  y = (doc as any).lastAutoTable.finalY + 4;
  doc.setFont(FONT, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  for (const t of [
    ...m.legend,
    'Beträge werden centgenau gerundet; Rundungsdifferenzen von ±0,01 € werden so ausgeglichen, dass die Summe aller Anteile genau den Gesamtkosten entspricht.',
  ])
    para(`• ${t}`, 0.5);
  doc.setTextColor(...DARK);
  y += 2;
  const legal =
    'Die Abrechnung erfolgt nach den im Mietvertrag vereinbarten Umlageschlüsseln (§ 556 BGB, BetrKV, HeizkostenV). ' +
    'Die zugrunde liegenden Belege können nach Absprache eingesehen werden. Einwendungen sind spätestens bis zum Ablauf ' +
    'des zwölften Monats nach Zugang dieser Abrechnung mitzuteilen (§ 556 Abs. 3 BGB).';
  doc.setFontSize(8);
  // Hinweistext + Unterschrift zusammenhalten (Unterschrift nie allein auf einer Seite)
  const legalH = doc.splitTextToSize(legal, R - L).length * 8 * doc.getLineHeightFactor() * 0.3528;
  if (y + legalH + 16 > 281) {
    doc.addPage();
    y = 25;
  }
  doc.setTextColor(...GREY);
  para(legal, 2);
  doc.setTextColor(...DARK);
  y += 9;
  doc.setDrawColor(...DARK);
  doc.line(L, y, L + 70, y);
  doc.line(R - 50, y, R, y);
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text(m.landlord.name ? `Unterschrift Vermieter (${m.landlord.name})` : 'Unterschrift Vermieter', L, y + 4);
  doc.text(`Erstellt am ${m.date}`, R, y + 4, { align: 'right' });

  // Fußzeile mit Seitenzahlen
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY);
    doc.text(`Nebenkostenabrechnung ${m.year} · ${m.tenantNames.join(', ')} · ${m.objectAddress}`, L, 287);
    doc.text(`Seite ${i} von ${pages}`, R, 287, { align: 'right' });
  }
  return doc;
}

export async function buildZip(calc: CalculationResult, data: AppData): Promise<Blob> {
  const zip = new JSZip();
  for (const apt of calc.apartments.filter((a) => a.occupied)) {
    zip.file(statementFilename(apt, data), buildStatementPdf(apt, calc, data).output('arraybuffer'));
  }
  return zip.generateAsync({ type: 'blob' });
}
