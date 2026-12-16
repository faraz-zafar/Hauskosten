import { categoryByKey } from './categories';
import type { AppData, Apartment, Expense } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newApartment(partial: Partial<Apartment> = {}): Apartment {
  return {
    id: uid(),
    name: '',
    floor: '',
    tenants: [''],
    area: '',
    adults: '1',
    children: '0',
    residentChanges: [],
    vacant: false,
    occupancyStart: '',
    occupancyEnd: '',
    advanceMonthly: '',
    advanceOverrides: {},
    ...partial,
  };
}

export function newExpense(category = 'sonstige', partial: Partial<Expense> = {}): Expense {
  const cat = categoryByKey(category);
  return {
    id: uid(),
    name: cat?.label ?? '',
    group: '',
    fixed: false,
    category,
    amount: '',
    reference: '',
    invoiceDate: '',
    periodStart: '',
    periodEnd: '',
    method: cat?.suggested ?? 'area',
    notes: '',
    recoverable: cat?.recoverable ?? true,
    includeVacantUnits: true,
    heatingBasePercent: '30',
    consumptionUnit: category === 'heizung' || category === 'warmwasser' ? 'kWh' : 'm³',
    values: {},
    ...partial,
  };
}

/**
 * Feste Kostenpositionen – immer vorhanden, Beträge werden vom Vermieter eingetragen.
 * Leere Beträge erscheinen nicht auf der Abrechnung.
 */
export const EXPENSE_TEMPLATE: { id: string; group: string; category: string; name: string; method: Expense['method'] }[] = [
  { id: 'grundsteuer', group: 'betriebskosten', category: 'grundsteuer', name: 'Grundsteuer', method: 'area' },
  { id: 'wohngebaeudeversicherung', group: 'betriebskosten', category: 'gebaeudeversicherung', name: 'Wohngebäudeversicherung', method: 'area' },
  { id: 'haftpflicht', group: 'betriebskosten', category: 'haftpflicht', name: 'Haftpflichtversicherung', method: 'area' },
  { id: 'schornsteinfeger', group: 'betriebskosten', category: 'schornstein', name: 'Schornsteinfeger', method: 'area' },
  { id: 'strassenreinigung', group: 'betriebskosten', category: 'strassenreinigung', name: 'Straßenreinigung', method: 'area' },
  { id: 'betriebskosten', group: 'betriebskosten', category: 'sonstige', name: 'Betriebskosten', method: 'area' },
  { id: 'muell80', group: 'muell', category: 'muell', name: '1 × 80 L Behälter', method: 'persons' },
  { id: 'muell120', group: 'muell', category: 'muell', name: '1 × 120 L Behälter', method: 'persons' },
  { id: 'entwaesserung', group: '', category: 'entwaesserung', name: 'Entwässerung', method: 'area' },
  { id: 'stromabrechnung', group: '', category: 'allgemeinstrom', name: 'Stromabrechnung', method: 'area' },
  { id: 'trinkwasser', group: 'wasser', category: 'frischwasser', name: 'Trinkwasser', method: 'persons' },
  { id: 'abwasser', group: 'wasser', category: 'abwasser', name: 'Abwassergebühr', method: 'persons' },
  { id: 'thermenwartung', group: '', category: 'wartung_heizung', name: 'Thermenwartung', method: 'area' },
];

export function defaultExpenses(amounts: Record<string, string> = {}): Expense[] {
  return EXPENSE_TEMPLATE.map((t) =>
    newExpense(t.category, { id: t.id, name: t.name, group: t.group, method: t.method, fixed: true, amount: amounts[t.id] ?? '' }),
  );
}

/** Ergänzt fehlende Vorlagenpositionen an ihrer Stelle (z. B. bei älteren gespeicherten Daten). */
export function ensureTemplate(data: AppData): AppData {
  const expenses = [...data.expenses];
  let changed = false;
  let insertAt = 0;
  for (const t of defaultExpenses()) {
    const i = expenses.findIndex((e) => e.id === t.id);
    if (i >= 0) insertAt = i + 1;
    else {
      expenses.splice(insertAt, 0, t);
      insertAt++;
      changed = true;
    }
  }
  return changed ? { ...data, expenses } : data;
}

export function emptyData(): AppData {
  const y = new Date().getFullYear() - 1;
  return {
    version: 1,
    building: {
      name: '',
      street: '',
      houseNumber: '',
      postalCode: '',
      city: '',
      totalArea: '',
      landlordName: '',
      landlordAddress: '',
      landlordContact: '',
      landlordIban: '',
      billingYear: String(y),
      periodStart: `${y}-01-01`,
      periodEnd: `${y}-12-31`,
      notes: '',
    },
    settings: { childWeight: '1', vacantPersons: '1' },
    apartments: [],
    expenses: defaultExpenses(),
  };
}

/** Beispieldaten (nur über das Menü ladbar) – Testszenario aus der Spezifikation. */
export function sampleData(): AppData {
  const occ = { occupancyStart: '2025-04-01', occupancyEnd: '2025-12-31', advanceMonthly: '172' };
  const apartments = [
    newApartment({ id: 'eg', name: 'Erdgeschoss', floor: 'EG', tenants: ['Familie Alvi'], area: '75', adults: '2', children: '0', ...occ }),
    newApartment({ id: 'og1', name: '1. Obergeschoss', floor: '1. OG', tenants: ['Familie Schmidt'], area: '85', adults: '2', children: '2', ...occ }),
    newApartment({ id: 'og2', name: '2. Obergeschoss', floor: '2. OG', tenants: [''], area: '75', adults: '0', children: '0', vacant: true, advanceMonthly: '' }),
    newApartment({ id: 'og3', name: '3. Obergeschoss', floor: '3. OG', tenants: ['Herr Yilmaz', 'Frau Yilmaz'], area: '85', adults: '2', children: '0', ...occ }),
  ];
  const expenses = defaultExpenses({
    grundsteuer: '412,50',
    wohngebaeudeversicherung: '986,40',
    haftpflicht: '118,20',
    schornsteinfeger: '96,00',
    strassenreinigung: '64,80',
    betriebskosten: '1063,18',
    muell80: '108,86',
    muell120: '163,28',
    entwaesserung: '82,41',
    stromabrechnung: '163,33',
    trinkwasser: '648,79',
    abwasser: '720,37',
    thermenwartung: '369,33',
  });
  return {
    version: 1,
    building: {
      name: 'Musterstraße 10',
      street: 'Musterstraße',
      houseNumber: '10',
      postalCode: '59065',
      city: 'Hamm',
      totalArea: '320',
      landlordName: 'Max Mustermann',
      landlordAddress: 'Beispielweg 5, 59065 Hamm',
      landlordContact: 'Tel. 02381 123456 · max@example.de',
      landlordIban: 'DE00 0000 0000 0000 0000 00',
      billingYear: '2025',
      periodStart: '2025-04-01',
      periodEnd: '2025-12-31',
      notes: '',
    },
    settings: { childWeight: '1', vacantPersons: '1' },
    apartments,
    expenses,
  };
}
