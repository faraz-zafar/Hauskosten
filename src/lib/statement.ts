import Decimal from 'decimal.js';
import { landlordAddress } from './address';
import { groupByKey } from './categories';
import { isoFromDay, periodDays, type ApartmentLine, type ApartmentResult, type CalculationResult } from './engine';
import { fmtDate, fmtEUR, fmtNum, slug, todayISO } from './format';
import type { AppData } from './types';

/** Daten für eine Abrechnung – gemeinsam genutzt von HTML-Vorschau und PDF. */
export function statementModel(apt: ApartmentResult, calc: CalculationResult, data: AppData) {
  const b = data.building;
  const a = apt.apartment;
  const address = `${b.street} ${b.houseNumber}`.trim();
  const cityLine = `${b.postalCode} ${b.city}`.trim();
  const occ = apt.occupancy;
  const tenants = a.tenants.filter((t) => t.trim());
  return {
    title: 'NEBENKOSTENABRECHNUNG',
    year: b.billingYear,
    landlord: { name: b.landlordName, address: landlordAddress(b), contact: b.landlordContact },
    tenantNames: tenants.length ? tenants : ['Mieter/in'],
    objectAddress: address,
    objectCity: cityLine,
    info: [
      ['Abrechnungszeitraum', `${fmtDate(b.periodStart)} – ${fmtDate(b.periodEnd)}`],
      ['Objekt', [address, cityLine].filter(Boolean).join(', ') || '–'],
      ['Wohnung / Lage', [a.name, a.floor].filter(Boolean).join(' · ')],
      ['Wohnfläche', `${fmtNum(Number(a.area.replace(',', '.')) || 0)} m²`],
      ['Personen', `${apt.personsLabel} (${fmtNum(Number(a.adults) || 0)} Erw., ${fmtNum(Number(a.children) || 0)} Kinder)`],
      [
        'Nutzungszeitraum',
        occ ? `${fmtDate(isoFromDay(occ.start))} – ${fmtDate(isoFromDay(occ.end))} (${periodDays(occ)} Tage)` : '–',
      ],
    ] as [string, string][],
    rows: buildRows(apt),
    details: buildDetails(apt),
    legend: [...new Set(apt.lines.map((l) => l.result.expense.method))].map((m) => LEGEND[m]).filter(Boolean),
    advanceFormula: advanceFormula(apt),
    resultFormula: `${fmtEUR(apt.totalCosts)} − ${fmtEUR(apt.advances.total)} = ${apt.balance.isNegative() ? '−' : ''}${fmtEUR(apt.balance.abs())}`,
    totalCosts: fmtEUR(apt.totalCosts),
    advances: fmtEUR(apt.advances.total),
    advanceMonths: apt.advances.paidMonths,
    balance: fmtEUR(apt.balance.abs()),
    kind: apt.kind,
    resultLabel: apt.kind === 'nachzahlung' ? 'Nachzahlung' : apt.kind === 'guthaben' ? 'Guthaben' : 'Ausgeglichen',
    paymentDeadline: b.paymentDeadline ? fmtDate(b.paymentDeadline) : null,
    paymentText:
      apt.kind === 'nachzahlung'
        ? `Bitte überweisen Sie den Nachzahlungsbetrag von ${fmtEUR(apt.balance)} ${
            b.paymentDeadline ? `bis spätestens ${fmtDate(b.paymentDeadline)}` : 'innerhalb von 30 Tagen nach Erhalt dieser Abrechnung'
          }.`
        : apt.kind === 'guthaben'
          ? `Ihr Guthaben von ${fmtEUR(apt.balance.abs())} wird Ihnen ${
              b.paymentDeadline ? `bis zum ${fmtDate(b.paymentDeadline)}` : 'innerhalb von 30 Tagen'
            } erstattet bzw. mit der nächsten Mietzahlung verrechnet.`
          : 'Ihre Vorauszahlungen decken die angefallenen Kosten genau.',
    notes: b.notes,
    date: fmtDate(todayISO()),
    city: b.city,
    deadline: calc.deadline ? fmtDate(calc.deadline) : null,
  };
}

export interface StatementLine {
  name: string;
  total: string;
  method: string;
  totalBasis: string;
  basis: string;
  share: string;
}

export interface MainRow {
  key: string;
  /** Bezeichnung auf der Abrechnung, z. B. "Total Betriebskosten". */
  name: string;
  /** Kurzbezeichnung für Übersichten, z. B. "Betriebskosten". */
  short: string;
  total: Decimal;
  share: Decimal;
  method: string;
  totalBasis: string;
  basis: string;
}

/**
 * Hauptzeilen: Gruppen (z. B. "Total Betriebskosten") werden zu einer Zeile zusammengefasst
 * (Summe der Unterpositionen), Einzelpositionen bleiben eine Zeile.
 */
function groupLines(apt: ApartmentResult) {
  const blocks: { key: string | null; lines: ApartmentLine[] }[] = [];
  for (const l of apt.lines) {
    const g = groupByKey(l.result.expense.group);
    const existing = g && blocks.find((b) => b.key === g.key);
    if (existing) existing.lines.push(l);
    else blocks.push({ key: g ? g.key : null, lines: [l] });
  }
  return blocks;
}

export function mainRows(apt: ApartmentResult): MainRow[] {
  return groupLines(apt).map((b) => {
    const g = b.key ? groupByKey(b.key)! : null;
    const first = b.lines[0];
    const same = (f: (l: (typeof b.lines)[number]) => string) => b.lines.every((l) => f(l) === f(first));
    const sameMethod = same((l) => l.result.methodLabel);
    return {
      key: g ? g.key : first.result.expense.id,
      name: g ? g.total : first.result.expense.name,
      short: g ? g.short : first.result.expense.name,
      total: b.lines.reduce((s, l) => s.plus(l.result.unitAmount ?? l.result.amount), new Decimal(0)),
      share: b.lines.reduce((s, l) => s.plus(l.share), new Decimal(0)),
      method: sameMethod ? first.result.methodLabel : 'gemischt',
      totalBasis: sameMethod && same((l) => l.result.totalBasis) ? first.result.totalBasis : '–',
      basis: sameMethod && same((l) => l.basis) ? first.basis : '–',
    };
  });
}

export interface DetailLine {
  name: string;
  /** Rechenweg ohne Ergebnis, z. B. "412,50 € × 75 m² ÷ 320 m²". */
  formula: string;
  share: string;
}

export interface DetailBlock {
  title: string;
  lines: DetailLine[];
  /** Summe der Gruppe (nur bei Gruppen mit mehreren Positionen). */
  subtotal: string | null;
}

/** Rechenweg einer Position in Worten/Zahlen – nachvollziehbar für Mieter. */
export function formulaFor(l: ApartmentLine): string {
  const r = l.result;
  const amount = fmtEUR(r.amount);
  switch (r.expense.method) {
    case 'flat':
      return `${fmtEUR(r.unitAmount ?? r.amount)} (voller Betrag je Wohnung)`;
    case 'units': {
      const days = /· (\d+)\/(\d+) Tage/.exec(l.basis);
      const n = r.totalBasis.replace('Einheiten', 'Wohnungen');
      return `${amount} ÷ ${n}${days ? ` × ${days[1]}/${days[2]} Tage` : ''}`;
    }
    case 'area':
    case 'persons':
    case 'consumption':
      return `${amount} × ${l.basis} ÷ ${r.totalBasis}`;
    case 'heating':
      return `${amount}: Grundkosten nach Wohnfläche, Rest nach Verbrauch (${l.basis} von ${r.totalBasis})`;
    case 'percentage':
      return `${amount} × ${l.basis}`;
    case 'manual':
      return 'manuell festgelegter Betrag';
    default:
      return '';
  }
}

const LEGEND: Record<string, string> = {
  area: 'Wohnfläche: Kosten × Ihre Wohnfläche ÷ Gesamtwohnfläche des Gebäudes. Nicht vermietete Fläche trägt der Vermieter.',
  persons:
    'Personen: Kosten × Personen in Ihrer Wohnung (Erwachsene + Kinder) ÷ Personen im ganzen Haus. Leerstehende Wohnungen zählen mit 1 Person – diesen Anteil trägt der Vermieter.',
  units: 'Wohneinheiten: Kosten ÷ Anzahl der Wohnungen im Haus. Den Anteil leerstehender Wohnungen trägt der Vermieter.',
  flat: 'Voller Betrag: Die Kosten fallen je Wohnung in voller Höhe an und werden nicht aufgeteilt.',
  consumption: 'Verbrauch: Kosten × Ihr Verbrauch ÷ Gesamtverbrauch.',
  heating: 'HeizkostenV: Grundkosten nach Wohnfläche, der übrige Teil nach Verbrauch.',
  percentage: 'Prozent: vereinbarter prozentualer Anteil an den Kosten.',
  manual: 'Manuell: vereinbarter fester Betrag.',
};

function buildDetails(apt: ApartmentResult): DetailBlock[] {
  return groupLines(apt).map((b) => {
    const g = b.key ? groupByKey(b.key)! : null;
    return {
      title: g ? g.total : b.lines[0].result.expense.name,
      lines: b.lines.map((l) => ({ name: l.result.expense.name, formula: formulaFor(l), share: fmtEUR(l.share) })),
      subtotal: g && b.lines.length > 1 ? fmtEUR(b.lines.reduce((s, l) => s.plus(l.share), new Decimal(0))) : null,
    };
  });
}

function advanceFormula(apt: ApartmentResult): string {
  const months = apt.advances.months.filter((m) => m.amount.gt(0));
  if (months.length === 0) return 'keine Vorauszahlungen';
  const allSame = months.every((m) => m.amount.equals(months[0].amount));
  return allSame
    ? `${months.length} Monate × ${fmtEUR(months[0].amount)} = ${fmtEUR(apt.advances.total)}`
    : `${months.map((m) => fmtEUR(m.amount)).join(' + ')} = ${fmtEUR(apt.advances.total)}`;
}

function buildRows(apt: ApartmentResult): StatementLine[] {
  return mainRows(apt).map((r) => ({
    name: r.name,
    total: fmtEUR(r.total),
    method: r.method,
    totalBasis: r.totalBasis,
    basis: r.basis,
    share: fmtEUR(r.share),
  }));
}

export type StatementModel = ReturnType<typeof statementModel>;

export function statementFilename(apt: ApartmentResult, data: AppData) {
  const name = apt.apartment.tenants.find((t) => t.trim()) || apt.apartment.name;
  return `Nebenkostenabrechnung_${data.building.billingYear}_${slug(apt.apartment.name)}_${slug(name)}.pdf`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

