import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import {
  calculateAdvancePayments,
  calculateAll,
  calculateExpense,
  calculateFinalBalance,
  parseNum,
  personDays,
  reconcileRoundingDifferences,
  toPeriod,
} from './engine';
import { defaultExpenses, emptyData, ensureTemplate, floorName, newApartment, newExpense, renameDefaultApartments, sampleData } from './sample';
import { statementModel } from './statement';
import { LANDLORD, type AppData } from './types';

const d = (s: string | number) => new Decimal(s);
const eur = (x: Decimal) => x.toFixed(2);

function withExpense(data: AppData, e: Parameters<typeof newExpense>[1], cat = 'sonstige'): AppData {
  return { ...data, expenses: [newExpense(cat, e)] };
}

describe('parseNum', () => {
  it('versteht deutsche und englische Schreibweise', () => {
    expect(parseNum('1.234,56')!.toString()).toBe('1234.56');
    expect(parseNum('1234,5')!.toString()).toBe('1234.5');
    expect(parseNum('648.79')!.toString()).toBe('648.79');
    expect(parseNum('172 €')!.toString()).toBe('172');
    expect(parseNum('')).toBeNull();
    expect(parseNum('abc')).toBeNull();
  });
});

describe('Testszenario (Spezifikation Abschnitt 12)', () => {
  const data = sampleData();
  const res = calculateAll(data);

  it('jede Kostenart ist vollständig verteilt (Mieter + Vermieter = Rechnung)', () => {
    expect(res.expenses).toHaveLength(13);
    for (const r of res.expenses) {
      expect(r.ok, r.errors.join()).toBe(true);
      const tenants = Object.values(r.shares).reduce((s, v) => s.plus(v), d(0));
      expect(eur(tenants.plus(r.landlordShare))).toBe(eur(r.amount));
      expect(r.difference.isZero()).toBe(true);
    }
  });

  it('Summe aller Mieteranteile + Leerstand = Gesamtkosten 5.736,11 € (Thermenwartung 3 × voll)', () => {
    expect(eur(res.totals.expenses)).toBe('5736.11');
    const tenants = res.apartments.reduce((s, a) => s.plus(a.totalCosts), d(0));
    expect(eur(tenants.plus(res.totals.landlordShare))).toBe('5736.11');
  });

  it('verteilt nach Wohnfläche korrekt (Leerstand trägt Vermieter)', () => {
    const r = calculateExpense(newExpense('sonstige', { amount: '2741,08', method: 'area' }), data);
    expect(eur(r.shares.eg)).toBe('642.44');
    expect(eur(r.shares.og1)).toBe('728.10');
    expect(eur(r.shares.og2)).toBe('0.00');
    expect(eur(r.shares.og3)).toBe('728.10');
    expect(eur(r.landlordShare)).toBe('642.44');
  });

  it('verteilt nach Personen mit fiktiver Leerstandsperson', () => {
    const r = res.expenses.find((x) => x.expense.id === 'trinkwasser')!; // 648,79 € / 9 Personen
    expect(eur(r.shares.eg)).toBe('144.18');
    expect(eur(r.shares.og1)).toBe('288.35');
    // Gleicher Rest bei EG und 3.OG: der Cent geht deterministisch an die zuerst gelistete Wohnung.
    expect(eur(r.shares.og3)).toBe('144.17');
    expect(eur(r.landlordShare)).toBe('72.09');
  });

  it('verteilt nach Wohneinheiten (Leerstand im Nenner)', () => {
    const r = calculateExpense(newExpense('allgemeinstrom', { amount: '163,33', method: 'units' }), data); // 163,33 € / 4
    const all = [r.shares.eg, r.shares.og1, r.shares.og3, r.landlordShare].map(eur);
    expect(all.filter((x) => x === '40.84')).toHaveLength(1);
    expect(all.filter((x) => x === '40.83')).toHaveLength(3);
    expect(eur(r.landlordShare)).toBe('40.83');
  });

  it('erzeugt drei Mieterabrechnungen, keine für Leerstand', () => {
    expect(res.apartments.filter((a) => a.occupied).map((a) => a.apartment.id)).toEqual(['eg', 'og1', 'og3']);
  });

  it('Vorauszahlungen: 9 Monate × 172 € = 1.548 €', () => {
    for (const a of res.apartments.filter((x) => x.occupied)) {
      expect(eur(a.advances.total)).toBe('1548.00');
      expect(a.advances.paidMonths).toBe(9);
    }
    expect(eur(res.apartments.find((a) => a.apartment.id === 'og2')!.advances.total)).toBe('0.00');
  });

  it('Saldo = Kosten − Vorauszahlungen', () => {
    for (const a of res.apartments.filter((x) => x.occupied)) {
      expect(eur(a.balance)).toBe(eur(a.totalCosts.minus(a.advances.total)));
    }
  });
});

describe('reconcileRoundingDifferences', () => {
  it('100 € / 3 ergibt exakt 100 € (deterministisch)', () => {
    const third = d(100).div(3);
    const out = reconcileRoundingDifferences(d(100), { a: third, b: third, c: third }, ['a', 'b', 'c']);
    expect([out.a, out.b, out.c].map(eur)).toEqual(['33.34', '33.33', '33.33']);
  });

  it('verteilt Restcents nach größtem Rest', () => {
    const out = reconcileRoundingDifferences(d('10.00'), { a: d('3.331'), b: d('3.336'), c: d('3.333') }, ['a', 'b', 'c']);
    expect([out.a, out.b, out.c].map(eur)).toEqual(['3.33', '3.34', '3.33']);
  });

  it('funktioniert mit negativen Beträgen (Gutschriften)', () => {
    const third = d(-100).div(3);
    const out = reconcileRoundingDifferences(d(-100), { a: third, b: third, c: third }, ['a', 'b', 'c']);
    expect(out.a.plus(out.b).plus(out.c).toFixed(2)).toBe('-100.00');
  });
});

describe('Unterjährige Mietzeiten', () => {
  const base = sampleData();
  base.building.periodStart = '2025-01-01';
  base.building.periodEnd = '2025-12-31';
  base.building.totalArea = '';
  base.apartments = [
    newApartment({ id: 'a', name: 'A', area: '50', adults: '1', occupancyStart: '2025-01-01', occupancyEnd: '2025-12-31', tenants: ['A'] }),
    newApartment({ id: 'b', name: 'B', area: '50', adults: '1', occupancyStart: '2025-07-01', occupancyEnd: '2025-12-31', tenants: ['B'] }),
  ];

  it('Wohnfläche zeitanteilig: Leerstand vor Einzug trägt der Vermieter', () => {
    const r = calculateExpense(newExpense('grundsteuer', { amount: '365', method: 'area' }), base);
    // B bewohnt 184 von 365 Tagen
    expect(eur(r.shares.a)).toBe('182.50');
    expect(eur(r.shares.b)).toBe('92.00');
    expect(eur(r.landlordShare)).toBe('90.50');
  });

  it('Personentage mit fiktiver Leerstandsperson', () => {
    const r = calculateExpense(newExpense('muell', { amount: '730', method: 'persons' }), base);
    // Personentage: A 365, B 184, Leerstand 181 → 730
    expect(eur(r.shares.a)).toBe('365.00');
    expect(eur(r.shares.b)).toBe('184.00');
    expect(eur(r.landlordShare)).toBe('181.00');
  });

  it('Vorauszahlungen nur für bewohnte Monate', () => {
    const apt = { ...base.apartments[1], advanceMonthly: '100' };
    expect(eur(calculateAdvancePayments(apt, base.building).total)).toBe('600.00');
    const withOverride = { ...apt, advanceOverrides: { '2025-07': '0', '2025-12': '150' } };
    expect(eur(calculateAdvancePayments(withOverride, base.building).total)).toBe('550.00');
  });

  it('berücksichtigt Änderungen der Personenzahl', () => {
    const apt = newApartment({
      adults: '1',
      occupancyStart: '2025-01-01',
      occupancyEnd: '2025-12-31',
      residentChanges: [{ id: 'c', from: '2025-07-01', adults: '2', children: '1' }],
    });
    const p = toPeriod('2025-01-01', '2025-12-31')!;
    // 181 Tage × 1 + 184 Tage × 3
    expect(personDays(apt, p, base.settings).toString()).toBe(String(181 + 184 * 3));
  });
});

describe('Weitere Verteilungsschlüssel', () => {
  const data = sampleData();

  it('Kinder mit halbem Gewicht', () => {
    const r = calculateExpense(newExpense('muell', { amount: '100', method: 'persons' }), {
      ...data,
      settings: { childWeight: '0.5', vacantPersons: '1' },
    });
    // EG 2, 1.OG 2+2×0,5 = 3, 3.OG 2, Leerstand 1 → 8
    expect(eur(r.shares.og1)).toBe('37.50');
    expect(eur(r.shares.eg)).toBe('25.00');
    expect(eur(r.landlordShare)).toBe('12.50');
  });

  it('Wohneinheiten ohne Leerstand im Nenner', () => {
    const r = calculateExpense(newExpense('allgemeinstrom', { amount: '90', method: 'units', includeVacantUnits: false }), data);
    expect(eur(r.shares.eg)).toBe('30.00');
    expect(eur(r.landlordShare)).toBe('0.00');
    expect(r.warnings.some((w) => w.includes('Leerstehende'))).toBe(true);
  });

  it('nach Verbrauch; Verbrauch leerer Wohnung trägt Vermieter', () => {
    const r = calculateExpense(
      newExpense('abwasser', { amount: '200', method: 'consumption', values: { eg: '30', og1: '50', og2: '0', og3: '20' } }),
      data,
    );
    expect(eur(r.shares.eg)).toBe('60.00');
    expect(eur(r.shares.og1)).toBe('100.00');
    expect(eur(r.shares.og3)).toBe('40.00');
    expect(eur(r.landlordShare)).toBe('0.00');
  });

  it('nach Verbrauch: fehlender Wert ist ein Fehler', () => {
    const r = calculateExpense(newExpense('abwasser', { amount: '200', method: 'consumption', values: { eg: '30' } }), data);
    expect(r.ok).toBe(false);
  });

  it('Heizkosten: 30 % Fläche, 70 % Verbrauch', () => {
    const r = calculateExpense(
      newExpense('heizung', { amount: '1000', method: 'heating', heatingBasePercent: '30', values: { eg: '1000', og1: '1000', og2: '0', og3: '2000' } }),
      data,
    );
    expect(r.ok).toBe(true);
    // EG: 300×75/320 + 700×1/4 = 70,3125 + 175
    expect(eur(r.shares.eg)).toBe('245.31');
    expect(eur(r.landlordShare)).toBe('70.31');
    expect(eur(Object.values(r.shares).reduce((s, v) => s.plus(v), r.landlordShare))).toBe('1000.00');
  });

  it('Heizkosten nach Wohnfläche erzeugt HeizkostenV-Warnung', () => {
    const r = calculateExpense(newExpense('heizung', { amount: '1000', method: 'area' }), data);
    expect(r.warnings.some((w) => w.includes('HeizkostenV'))).toBe(true);
  });

  it('manuelle Verteilung muss aufgehen', () => {
    const ok = calculateExpense(newExpense('sonstige', { amount: '100', method: 'manual', values: { eg: '50', og1: '30', og3: '20' } }), data);
    expect(ok.ok).toBe(true);
    expect(eur(ok.shares.og1)).toBe('30.00');
    const bad = calculateExpense(newExpense('sonstige', { amount: '100', method: 'manual', values: { eg: '50', og1: '30' } }), data);
    expect(bad.ok).toBe(false);
  });

  it('Prozentverteilung muss 100 % ergeben', () => {
    const ok = calculateExpense(
      newExpense('sonstige', { amount: '100', method: 'percentage', values: { eg: '33.33', og1: '33.33', og3: '33.34' } }),
      data,
    );
    expect(ok.ok).toBe(true);
    expect(eur(ok.shares.og3)).toBe('33.34');
    const bad = calculateExpense(newExpense('sonstige', { amount: '100', method: 'percentage', values: { eg: '50', [LANDLORD]: '10' } }), data);
    expect(bad.ok).toBe(false);
  });

  it('nicht umlagefähige Kosten trägt vollständig der Vermieter', () => {
    const r = calculateExpense(newExpense('reparatur', { amount: '500', method: 'area' }), data);
    expect(r.ok).toBe(true);
    expect(eur(r.landlordShare)).toBe('500.00');
    expect(eur(r.tenantTotal)).toBe('0.00');
  });

  it('erkennt mögliche Doppelerfassung', () => {
    const e1 = newExpense('muell', { amount: '100', reference: 'R-1' });
    const e2 = newExpense('muell', { amount: '120', reference: 'R-1' });
    const res = calculateAll({ ...data, expenses: [e1, e2] });
    expect(res.warnings.some((w) => w.includes('Doppelerfassung'))).toBe(true);
  });

  it('withExpense-Helfer: leeres Szenario ohne Fehler', () => {
    const res = calculateAll(withExpense(data, { amount: '0', method: 'area' }));
    expect(res.expenses[0].ok).toBe(true);
  });
});

describe('calculateFinalBalance', () => {
  it('Nachzahlung / Guthaben / ausgeglichen', () => {
    expect(calculateFinalBalance(d(100), d(80)).kind).toBe('nachzahlung');
    expect(calculateFinalBalance(d(80), d(100)).kind).toBe('guthaben');
    expect(calculateFinalBalance(d(80), d(80)).kind).toBe('ausgeglichen');
  });
});

describe('Feste Kostenpositionen (Vorlage)', () => {
  it('neue Abrechnung enthält alle 13 Positionen ohne Beträge', () => {
    const d0 = emptyData();
    expect(d0.expenses.map((e) => e.name)).toEqual([
      'Grundsteuer', 'Wohngebäudeversicherung', 'Haftpflichtversicherung', 'Schornsteinfeger', 'Straßenreinigung', 'Betriebskosten',
      '1 × 80 L Behälter', '1 × 120 L Behälter', 'Entwässerung', 'Stromabrechnung', 'Trinkwasser', 'Abwassergebühr', 'Thermenwartung',
    ]);
    expect(d0.expenses.every((e) => e.amount === '' && e.fixed)).toBe(true);
    const res = calculateAll(d0);
    expect(res.expenses.every((r) => r.ok && !r.entered)).toBe(true);
    expect(eur(res.totals.expenses)).toBe('0.00');
  });

  it('nur eingetragene Beträge erscheinen auf der Abrechnung', () => {
    const data = sampleData();
    data.expenses = defaultExpenses({ grundsteuer: '320', trinkwasser: '90' });
    const res = calculateAll(data);
    const eg = res.apartments.find((a) => a.apartment.id === 'eg')!;
    expect(eg.lines.map((l) => l.result.expense.name)).toEqual(['Grundsteuer', 'Trinkwasser']);
    expect(eur(eg.totalCosts)).toBe('95.00'); // 320 × 75/320 + 90 × 2/9
  });

  it('Abrechnung zeigt nur Hauptzeilen mit Summen der Unterpositionen', () => {
    const data = sampleData();
    const res = calculateAll(data);
    const eg = res.apartments.find((a) => a.apartment.id === 'eg')!;
    const m = statementModel(eg, res, data);
    expect(m.rows.map((r) => r.name)).toEqual([
      'Total Betriebskosten', 'Müllabfuhrgebühr', 'Entwässerung', 'Stromabrechnung', 'Total Wasserabrechnung', 'Thermenwartung',
    ]);
    const sumOf = (group: string) =>
      eg.lines.filter((l) => l.result.expense.group === group).reduce((s, l) => s.plus(l.share), d(0));
    const money = (x: Decimal) => `${x.toFixed(2).replace('.', ',')} €`;
    const bk = m.rows[0];
    expect(bk.total.replace(/\s/g, ' ')).toBe('2.741,08 €');
    expect(bk.method).toBe('Wohnfläche');
    expect(bk.share.replace(/\s/g, ' ')).toBe(money(sumOf('betriebskosten')));
    expect(m.rows[1].share.replace(/\s/g, ' ')).toBe(money(sumOf('muell')));
    expect(m.rows[4].share.replace(/\s/g, ' ')).toBe(money(sumOf('wasser')));
  });
});

describe('Gesamtwohnfläche des Gebäudes', () => {
  const three = () => {
    const data = sampleData();
    data.apartments = data.apartments.filter((a) => a.id !== 'og2'); // nur 3 Wohnungen erfasst: 245 m²
    return data;
  };

  it('nicht zugeordnete Fläche (320 − 245 = 75 m²) trägt der Vermieter', () => {
    const data = three();
    data.building.totalArea = '320';
    const r = calculateExpense(newExpense('grundsteuer', { amount: '2741,08', method: 'area' }), data);
    expect(r.totalBasis.replace(/\s/g, ' ')).toBe('320 m²');
    expect(eur(r.shares.eg)).toBe('642.44');
    expect(eur(r.shares.og1)).toBe('728.10');
    expect(eur(r.landlordShare)).toBe('642.44');
  });

  it('ohne Gesamtfläche wird die Summe der Wohnungen verwendet', () => {
    const data = three();
    data.building.totalArea = '';
    const r = calculateExpense(newExpense('grundsteuer', { amount: '245', method: 'area' }), data);
    expect(eur(r.shares.eg)).toBe('75.00');
    expect(eur(r.landlordShare)).toBe('0.00');
  });

  it('warnt, wenn die Gesamtfläche kleiner als die Summe ist', () => {
    const data = three();
    data.building.totalArea = '200';
    const r = calculateExpense(newExpense('grundsteuer', { amount: '245', method: 'area' }), data);
    expect(r.warnings.some((w) => w.includes('kleiner'))).toBe(true);
    expect(eur(r.shares.eg)).toBe('75.00');
  });
});

describe('ensureTemplate', () => {
  it('fügt fehlende Position (Stromabrechnung) an der richtigen Stelle ein, Beträge bleiben erhalten', () => {
    const old = emptyData();
    old.expenses = old.expenses.filter((e) => e.id !== 'stromabrechnung');
    old.expenses[0].amount = '100';
    const fixed = ensureTemplate(old);
    const ids = fixed.expenses.map((e) => e.id);
    expect(ids.indexOf('stromabrechnung')).toBe(ids.indexOf('entwaesserung') + 1);
    expect(fixed.expenses[0].amount).toBe('100');
    expect(fixed.expenses).toHaveLength(13);
  });
});

describe('Thermenwartung: voller Betrag je Wohnung', () => {
  it('jede vermietete Wohnung zahlt den Betrag unverändert, Leerstand nichts', () => {
    const data = sampleData();
    const r = calculateAll(data).expenses.find((x) => x.expense.id === 'thermenwartung')!;
    expect(r.expense.method).toBe('flat');
    expect(eur(r.shares.eg)).toBe('369.33');
    expect(eur(r.shares.og1)).toBe('369.33');
    expect(eur(r.shares.og3)).toBe('369.33');
    expect(eur(r.shares.og2)).toBe('0.00');
    expect(eur(r.amount)).toBe(eur(d('369.33').times(3)));
    expect(r.ok).toBe(true);
  });

  it('auf der Abrechnung steht der eingegebene Betrag', () => {
    const data = sampleData();
    const res = calculateAll(data);
    const m = statementModel(res.apartments[0], res, data);
    const row = m.rows.find((r) => r.name === 'Thermenwartung')!;
    expect(row.total.replace(/\s/g, ' ')).toBe('369,33 €');
    expect(row.share.replace(/\s/g, ' ')).toBe('369,33 €');
  });

  it('ältere Daten (Wohnfläche) werden einmalig umgestellt', () => {
    const old = emptyData();
    old.expenses = old.expenses.map((e) => (e.id === 'thermenwartung' ? { ...e, method: 'area' as const, flatMigrated: undefined, migrated: undefined } : e));
    expect(ensureTemplate(old).expenses.find((e) => e.id === 'thermenwartung')!.method).toBe('flat');
  });
});

describe('Zahlungsfrist & Übersicht', () => {
  it('Zahlungsfrist erscheint im Zahlungstext', () => {
    const data = sampleData();
    data.building.paymentDeadline = '2026-03-31';
    const res = calculateAll(data);
    const nach = res.apartments.find((a) => a.kind === 'nachzahlung')!;
    expect(statementModel(nach, res, data).paymentText).toContain('bis spätestens 31.03.2026');
    expect(statementModel(nach, res, data).paymentDeadline).toBe('31.03.2026');
    data.building.paymentDeadline = '';
    expect(statementModel(nach, calculateAll(data), data).paymentText).toContain('innerhalb von 30 Tagen');
  });

  it('Kurzbezeichnungen der Hauptzeilen für die Übersicht', async () => {
    const { mainRows } = await import('./statement');
    const res = calculateAll(sampleData());
    const rows = mainRows(res.apartments[0]);
    expect(rows.map((r) => r.short)).toEqual(['Betriebskosten', 'Müllabfuhr', 'Entwässerung', 'Stromabrechnung', 'Wasser', 'Thermenwartung']);
    expect(eur(rows.reduce((s, r) => s.plus(r.share), d(0)))).toBe(eur(res.apartments[0].totalCosts));
  });
});

describe('Stromabrechnung nach Wohneinheiten', () => {
  it('wird gleichmäßig je Wohnung verteilt, Leerstand trägt der Vermieter', () => {
    const res = calculateAll(sampleData()); // 163,33 € / 4 Wohnungen (eine leer)
    const r = res.expenses.find((x) => x.expense.id === 'stromabrechnung')!;
    expect(r.expense.method).toBe('units');
    expect([r.shares.eg, r.shares.og1, r.shares.og3].map(eur)).toEqual(['40.84', '40.83', '40.83']);
    expect(eur(r.landlordShare)).toBe('40.83');
  });

  it('3 Wohnungen ohne Leerstand: je ein Drittel', () => {
    const data = sampleData();
    data.apartments = data.apartments.filter((a) => a.id !== 'og2');
    data.expenses = defaultExpenses({ stromabrechnung: '90' });
    const r = calculateAll(data).expenses.find((x) => x.expense.id === 'stromabrechnung')!;
    expect([r.shares.eg, r.shares.og1, r.shares.og3].map(eur)).toEqual(['30.00', '30.00', '30.00']);
  });

  it('ältere Daten (Wohnfläche) werden einmalig umgestellt, spätere Änderungen bleiben', () => {
    const old = emptyData();
    old.expenses = old.expenses.map((e) => (e.id === 'stromabrechnung' ? { ...e, method: 'area' as const, migrated: undefined } : e));
    const once = ensureTemplate(old);
    expect(once.expenses.find((e) => e.id === 'stromabrechnung')!.method).toBe('units');
    // Nutzer stellt bewusst zurück auf Wohnfläche → bleibt so
    once.expenses = once.expenses.map((e) => (e.id === 'stromabrechnung' ? { ...e, method: 'area' as const } : e));
    expect(ensureTemplate(once).expenses.find((e) => e.id === 'stromabrechnung')!.method).toBe('area');
  });
});

describe('Etagennamen', () => {
  it('Erdgeschoss, 1. Obergeschoss, 2. Obergeschoss …', () => {
    expect([0, 1, 2, 3].map((i) => floorName(i).name)).toEqual(['Erdgeschoss', '1. Obergeschoss', '2. Obergeschoss', '3. Obergeschoss']);
    expect(floorName(1).floor).toBe('1. OG');
  });

  it('benennt nur automatische Namen um, eigene Namen bleiben', () => {
    const data = emptyData();
    data.apartments = [newApartment({ name: 'Wohnung 1' }), newApartment({ name: 'Dachwohnung' }), newApartment({ name: 'Wohnung 3' })];
    const out = renameDefaultApartments(data).apartments.map((a) => a.name);
    expect(out).toEqual(['Erdgeschoss', 'Dachwohnung', '2. Obergeschoss']);
  });
});

describe('Vereinfachte Wohnungseingabe', () => {
  it('Leerstand automatisch: kein Name und 0 Personen', async () => {
    const { isVacantByInput } = await import('./sample');
    expect(isVacantByInput(newApartment({ tenants: [''], adults: '0', children: '0' }))).toBe(true);
    expect(isVacantByInput(newApartment({ tenants: [''], adults: '2', children: '0' }))).toBe(false);
    expect(isVacantByInput(newApartment({ tenants: ['Faraz'], adults: '0', children: '0' }))).toBe(false);
  });

  it('prepareData setzt ausgeblendete Felder zurück', async () => {
    const { prepareData } = await import('./sample');
    const d0 = sampleData();
    d0.apartments[0] = { ...d0.apartments[0], occupancyStart: '2025-06-01', tenants: ['A', 'B'], residentChanges: [{ id: 'x', from: '2025-07-01', adults: '5', children: '0' }] };
    const out = prepareData(d0).apartments;
    expect(out[0].occupancyStart).toBe('');
    expect(out[0].tenants).toEqual(['A']);
    expect(out[0].residentChanges).toEqual([]);
    expect(out.find((a) => a.id === 'og2')!.vacant).toBe(true);
  });

  it('Beispiel bleibt abgestimmt nach Aufbereitung', async () => {
    const { prepareData } = await import('./sample');
    const res = calculateAll(prepareData(sampleData()));
    for (const r of res.expenses) expect(r.difference.isZero()).toBe(true);
    expect(res.apartments.filter((a) => a.occupied)).toHaveLength(3);
  });
});

describe('Rechenweg auf der Abrechnung', () => {
  const nb = (x: string) => x.replace(/\s/g, ' ');
  it('zeigt nachvollziehbare Formeln je Position', () => {
    const data = sampleData();
    const res = calculateAll(data);
    const og1 = res.apartments.find((a) => a.apartment.id === 'og1')!;
    const m = statementModel(og1, res, data);
    const all = m.details.flatMap((b) => b.lines.map((l) => `${l.name}: ${nb(l.formula)} = ${nb(l.share)}`));
    expect(all).toContain('Grundsteuer: 412,50 € × 85 m² ÷ 320 m² = 109,57 €');
    expect(all).toContain('Trinkwasser: 648,79 € × 4 Pers. ÷ 9 Pers. (inkl. 1 Leerst.) = 288,35 €');
    expect(all).toContain('Stromabrechnung: 163,33 € ÷ 4 Wohnungen = 40,83 €');
    expect(all).toContain('Thermenwartung: 369,33 € (voller Betrag je Wohnung) = 369,33 €');
    expect(nb(m.advanceFormula)).toBe('9 Monate × 172,00 € = 1.548,00 €');
    expect(nb(m.resultFormula)).toBe(`${nb(m.totalCosts)} − 1.548,00 € = ${nb(m.balance)}`);
    expect(m.details[0].subtotal).not.toBeNull();
    expect(m.legend.length).toBeGreaterThan(0);
  });

  it('Guthaben wird mit Minus dargestellt', () => {
    const data = sampleData();
    const res = calculateAll(data);
    const gut = res.apartments.find((a) => a.kind === 'guthaben');
    if (gut) expect(statementModel(gut, res, data).resultFormula).toContain('= −');
  });
});
