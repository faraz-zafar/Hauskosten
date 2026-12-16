import Decimal from 'decimal.js';
import { groupByKey } from './categories';
import { isoFromDay, periodDays, type ApartmentResult, type CalculationResult } from './engine';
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
    landlord: { name: b.landlordName, address: b.landlordAddress, contact: b.landlordContact, iban: b.landlordIban },
    tenantNames: tenants.length ? tenants : ['Mieter/in'],
    objectAddress: address,
    objectCity: cityLine,
    info: [
      ['Abrechnungszeitraum', `${fmtDate(b.periodStart)} – ${fmtDate(b.periodEnd)}`],
      ['Objekt', [address, cityLine].filter(Boolean).join(', ') || b.name],
      ['Wohnung / Lage', [a.name, a.floor].filter(Boolean).join(' · ')],
      ['Wohnfläche', `${fmtNum(Number(a.area.replace(',', '.')) || 0)} m²`],
      ['Personen', `${apt.personsLabel} (${fmtNum(Number(a.adults) || 0)} Erw., ${fmtNum(Number(a.children) || 0)} Kinder)`],
      [
        'Nutzungszeitraum',
        occ ? `${fmtDate(isoFromDay(occ.start))} – ${fmtDate(isoFromDay(occ.end))} (${periodDays(occ)} Tage)` : '–',
      ],
    ] as [string, string][],
    blocks: buildBlocks(apt),
    totalCosts: fmtEUR(apt.totalCosts),
    advances: fmtEUR(apt.advances.total),
    advanceMonths: apt.advances.paidMonths,
    balance: fmtEUR(apt.balance.abs()),
    kind: apt.kind,
    resultLabel: apt.kind === 'nachzahlung' ? 'Nachzahlung' : apt.kind === 'guthaben' ? 'Guthaben' : 'Ausgeglichen',
    paymentText:
      apt.kind === 'nachzahlung'
        ? `Bitte überweisen Sie den Nachzahlungsbetrag von ${fmtEUR(apt.balance)} innerhalb von 30 Tagen nach Erhalt dieser Abrechnung${b.landlordIban ? ` auf das Konto IBAN ${b.landlordIban}` : ''}.`
        : apt.kind === 'guthaben'
          ? `Ihr Guthaben von ${fmtEUR(apt.balance.abs())} wird Ihnen innerhalb von 30 Tagen erstattet bzw. mit der nächsten Mietzahlung verrechnet.`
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

/** Block = Gruppe mit Zwischensumme (z. B. "Total Betriebskosten") oder einzelne Position. */
export interface StatementBlock {
  label: string | null;
  totalLabel: string | null;
  total: string;
  share: string;
  lines: StatementLine[];
}

function buildBlocks(apt: ApartmentResult): StatementBlock[] {
  const blocks: { key: string | null; lines: typeof apt.lines }[] = [];
  for (const l of apt.lines) {
    const g = groupByKey(l.result.expense.group);
    const existing = g && blocks.find((b) => b.key === g.key);
    if (existing) existing.lines.push(l);
    else blocks.push({ key: g ? g.key : null, lines: [l] });
  }
  return blocks.map((b) => {
    const g = b.key ? groupByKey(b.key)! : null;
    const total = b.lines.reduce((s, l) => s.plus(l.result.amount), new Decimal(0));
    const share = b.lines.reduce((s, l) => s.plus(l.share), new Decimal(0));
    return {
      label: g?.label ?? null,
      totalLabel: g?.total ?? null,
      total: fmtEUR(total),
      share: fmtEUR(share),
      lines: b.lines.map((l) => ({
        name: l.result.expense.name,
        total: fmtEUR(l.result.amount),
        method: l.result.methodLabel,
        totalBasis: l.result.totalBasis,
        basis: l.basis,
        share: fmtEUR(l.share),
      })),
    };
  });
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

