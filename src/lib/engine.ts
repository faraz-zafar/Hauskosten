/**
 * Berechnungs-Engine für die Nebenkostenabrechnung – unabhängig von der UI.
 *
 * Grundprinzip: Jede Verteilungsmethode liefert *Gewichte* je Empfänger
 * (Wohnungs-ID oder LANDLORD für Leerstand/Vermieteranteil). Der Betrag wird
 * exakt (Decimal.js) anteilig verteilt und erst ganz am Ende auf Cent gerundet.
 * Rundungsdifferenzen werden deterministisch ausgeglichen, sodass
 * Summe(Mieteranteile) + Vermieteranteil == Rechnungsbetrag gilt.
 */
import Decimal from 'decimal.js';
import { categoryByKey, METHOD_SHORT } from './categories';
import { fmtDate, fmtNum } from './format';
import { LANDLORD, type AppData, type Apartment, type Building, type Expense, type Settings } from './types';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

const ZERO = new Decimal(0);

// ---------------------------------------------------------------------------
// Hilfsfunktionen: Zahlen & Datum
// ---------------------------------------------------------------------------

/** Parst deutsche oder englische Zahlenschreibweise ("1.234,56", "1234.56", "1234,5"). */
export function parseNum(input: string | number | undefined | null): Decimal | null {
  if (input === undefined || input === null) return null;
  let s = String(input).trim().replace(/\s|€|%/g, '');
  if (s === '') return null;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return null;
  try {
    return new Decimal(s);
  } catch {
    return null;
  }
}

/** Wie parseNum, aber leer/ungültig -> 0. */
export const num = (s: string | undefined | null): Decimal => parseNum(s) ?? ZERO;

/** Tagesnummer (UTC) für ISO-Datum. */
export function dayNum(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? null : Math.round(t / 86_400_000);
}

export function isoFromDay(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

export interface Period {
  start: number;
  end: number; // inklusive
}

export const periodDays = (p: Period) => p.end - p.start + 1;

export function toPeriod(start: string, end: string): Period | null {
  const s = dayNum(start);
  const e = dayNum(end);
  if (s === null || e === null || e < s) return null;
  return { start: s, end: e };
}

export function intersect(a: Period, b: Period): Period | null {
  const start = Math.max(a.start, b.start);
  const end = Math.min(a.end, b.end);
  return end >= start ? { start, end } : null;
}

/** Zeitraum, in dem die Wohnung innerhalb von `period` vermietet ist (null = Leerstand). */
export function occupiedRange(apt: Apartment, period: Period): Period | null {
  if (apt.vacant) return null;
  const s = dayNum(apt.occupancyStart) ?? -Infinity;
  const e = dayNum(apt.occupancyEnd) ?? Infinity;
  return intersect(period, { start: s, end: e });
}

export function occupiedDays(apt: Apartment, period: Period): number {
  const r = occupiedRange(apt, period);
  return r ? periodDays(r) : 0;
}

/** Gewichtete Personenzahl an einem Tag (Kinder ggf. mit Faktor). */
export function personsOn(apt: Apartment, day: number, settings: Settings): Decimal {
  let adults = apt.adults;
  let children = apt.children;
  const changes = [...apt.residentChanges]
    .filter((c) => dayNum(c.from) !== null)
    .sort((a, b) => dayNum(a.from)! - dayNum(b.from)!);
  for (const c of changes) {
    if (dayNum(c.from)! <= day) {
      adults = c.adults;
      children = c.children;
    }
  }
  const childWeight = parseNum(settings.childWeight) ?? new Decimal(1);
  return num(adults).plus(num(children).times(childWeight));
}

/** Personentage der Wohnung im Zeitraum (nur vermietete Tage). */
export function personDays(apt: Apartment, period: Period, settings: Settings): Decimal {
  const r = occupiedRange(apt, period);
  if (!r) return ZERO;
  // Segmentweise statt tageweise: Wechsel-Daten sind die einzigen Bruchstellen.
  const breaks = new Set<number>([r.start, r.end + 1]);
  for (const c of apt.residentChanges) {
    const d = dayNum(c.from);
    if (d !== null && d > r.start && d <= r.end) breaks.add(d);
  }
  const pts = [...breaks].sort((a, b) => a - b);
  let total = ZERO;
  for (let i = 0; i < pts.length - 1; i++) {
    total = total.plus(personsOn(apt, pts[i], settings).times(pts[i + 1] - pts[i]));
  }
  return total;
}

// ---------------------------------------------------------------------------
// Verteilungsmethoden: liefern Gewichte je Empfänger
// ---------------------------------------------------------------------------

export interface Weights {
  /** Gewicht je Empfänger (Wohnungs-ID oder LANDLORD). */
  weights: Record<string, Decimal>;
  /** Anzeige der Bezugsgröße je Wohnung, z. B. "75 m²". */
  basis: Record<string, string>;
  /** Anzeige der Gesamtbezugsgröße, z. B. "320 m²". */
  totalBasis: string;
  errors: string[];
  warnings: string[];
}

const empty = (): Weights => ({ weights: {}, basis: {}, totalBasis: '', errors: [], warnings: [] });

function daysNote(occ: number, total: number): string {
  return occ < total ? ` · ${occ}/${total} Tage` : '';
}

/**
 * A. Nach Wohnfläche – zeitanteilig; Leerstandsflächen trägt der Vermieter.
 * `buildingArea` = eingegebene Gesamtwohnfläche; nicht zugeordnete Fläche trägt ebenfalls der Vermieter.
 */
export function calculateAreaShare(apts: Apartment[], period: Period, buildingArea?: string): Weights {
  const w = empty();
  const days = periodDays(period);
  let totalArea = ZERO;
  let assigned = ZERO;
  for (const a of apts) {
    const area = parseNum(a.area);
    if (!area || area.lte(0)) {
      w.errors.push(`Wohnfläche fehlt für „${a.name || 'Wohnung'}“.`);
      continue;
    }
    totalArea = totalArea.plus(area);
    const occ = occupiedDays(a, period);
    const weight = area.times(occ);
    w.weights[a.id] = weight;
    assigned = assigned.plus(weight);
    w.basis[a.id] = `${fmtNum(area)} m²${daysNote(occ, days)}`;
  }
  const entered = parseNum(buildingArea);
  if (entered && entered.gt(0)) {
    if (entered.lt(totalArea))
      w.warnings.push(
        `Gesamtwohnfläche (${fmtNum(entered)} m²) ist kleiner als die Summe der Wohnungen (${fmtNum(totalArea)} m²) – Summe wird verwendet.`,
      );
    else totalArea = entered;
  }
  w.weights[LANDLORD] = totalArea.times(days).minus(assigned);
  w.totalBasis = `${fmtNum(totalArea)} m²`;
  if (totalArea.isZero()) w.errors.push('Gesamtwohnfläche ist 0.');
  return w;
}

/** B. Nach Personen – Personentage; Leerstand mit fiktiver Personenzahl zu Lasten des Vermieters. */
export function calculatePersonShare(apts: Apartment[], period: Period, settings: Settings): Weights {
  const w = empty();
  const days = periodDays(period);
  const vacantPersons = parseNum(settings.vacantPersons) ?? ZERO;
  let tenantPD = ZERO;
  let vacancyPD = ZERO;
  for (const a of apts) {
    const occ = occupiedDays(a, period);
    const pd = personDays(a, period, settings);
    w.weights[a.id] = pd;
    tenantPD = tenantPD.plus(pd);
    vacancyPD = vacancyPD.plus(vacantPersons.times(days - occ));
    w.basis[a.id] = occ > 0 ? `${fmtNum(pd.div(occ))} Pers.${daysNote(occ, days)}` : '0 Pers.';
    if (occ > 0 && pd.isZero()) w.warnings.push(`„${a.name}“ ist vermietet, hat aber 0 Personen.`);
  }
  w.weights[LANDLORD] = vacancyPD;
  const totalAvg = tenantPD.plus(vacancyPD).div(days);
  const vacAvg = vacancyPD.div(days);
  w.totalBasis = `${fmtNum(totalAvg)} Pers.` + (vacAvg.gt(0) ? ` (inkl. ${fmtNum(vacAvg)} Leerst.)` : '');
  if (tenantPD.plus(vacancyPD).isZero()) w.errors.push('Gesamtpersonenzahl ist 0.');
  if (vacantPersons.isZero() && apts.some((a) => occupiedDays(a, period) < days))
    w.warnings.push('Leerstand wird mit 0 Personen angesetzt – Leerstandskosten tragen dann die Mieter.');
  return w;
}

/** C. Nach Wohneinheiten – je Einheit gleich, zeitanteilig. */
export function calculateUnitShare(apts: Apartment[], period: Period, includeVacant: boolean): Weights {
  const w = empty();
  const days = periodDays(period);
  let landlord = ZERO;
  let units = 0;
  for (const a of apts) {
    const occ = occupiedDays(a, period);
    const fullyVacant = occ === 0;
    if (fullyVacant && !includeVacant) {
      w.basis[a.id] = 'nicht berücksichtigt';
      continue;
    }
    units++;
    w.weights[a.id] = new Decimal(occ);
    landlord = landlord.plus(days - occ);
    w.basis[a.id] = `1 Einheit${daysNote(occ, days)}`;
  }
  w.weights[LANDLORD] = landlord;
  w.totalBasis = `${units} Einheiten`;
  if (units === 0) w.errors.push('Keine Wohneinheiten vorhanden.');
  if (!includeVacant && apts.some((a) => occupiedDays(a, period) === 0))
    w.warnings.push('Leerstehende Wohnungen sind nicht im Nenner – ihr Anteil wird auf die Mieter verteilt.');
  return w;
}

/** D. Nach Verbrauch – Zählerwerte; Verbrauch leerstehender Wohnungen trägt der Vermieter. */
export function calculateConsumptionShare(
  apts: Apartment[],
  period: Period,
  values: Record<string, string>,
  unit: string,
): Weights {
  const w = empty();
  const u = unit || 'Einh.';
  let total = ZERO;
  let landlord = parseNum(values[LANDLORD]) ?? ZERO;
  for (const a of apts) {
    const v = parseNum(values[a.id]);
    const occ = occupiedDays(a, period);
    if (v === null) {
      if (occ > 0) w.errors.push(`Verbrauch fehlt für „${a.name}“.`);
      w.weights[a.id] = ZERO;
      w.basis[a.id] = '–';
      continue;
    }
    if (v.lt(0)) {
      w.errors.push(`Negativer Verbrauch bei „${a.name}“.`);
      continue;
    }
    total = total.plus(v);
    if (occ === 0) {
      landlord = landlord.plus(v); // Leerstand
      w.weights[a.id] = ZERO;
    } else {
      w.weights[a.id] = v;
    }
    w.basis[a.id] = `${fmtNum(v, 3)} ${u}`;
  }
  if (landlord.lt(0)) w.errors.push('Negativer Vermieteranteil beim Verbrauch.');
  w.weights[LANDLORD] = landlord;
  total = total.plus(parseNum(values[LANDLORD]) ?? ZERO);
  w.totalBasis = `${fmtNum(total, 3)} ${u}`;
  if (total.isZero()) w.errors.push('Gesamtverbrauch ist 0.');
  return w;
}

/** Normiert Gewichte auf Summe 1. */
function normalize(weights: Record<string, Decimal>): Record<string, Decimal> {
  const sum = Object.values(weights).reduce((s, v) => s.plus(v), ZERO);
  const out: Record<string, Decimal> = {};
  for (const [k, v] of Object.entries(weights)) out[k] = sum.isZero() ? ZERO : v.div(sum);
  return out;
}

/** Heizkosten nach HeizkostenV: Grundkosten (30–50 %) nach Fläche, Rest nach Verbrauch. */
export function calculateHeatingShare(
  apts: Apartment[],
  period: Period,
  values: Record<string, string>,
  unit: string,
  basePercent: string,
  buildingArea?: string,
): Weights {
  const w = empty();
  const base = parseNum(basePercent);
  if (!base || base.lt(0) || base.gt(100)) {
    w.errors.push('Grundkostenanteil (%) ist ungültig.');
    return w;
  }
  if (base.lt(30) || base.gt(50))
    w.warnings.push('HeizkostenV § 7/8: Grundkostenanteil sollte zwischen 30 % und 50 % liegen.');
  const area = calculateAreaShare(apts, period, buildingArea);
  const cons = calculateConsumptionShare(apts, period, values, unit);
  w.errors.push(...area.errors, ...cons.errors);
  w.warnings.push(...area.warnings, ...cons.warnings);
  if (w.errors.length) return w;
  const fa = base.div(100);
  const fc = new Decimal(1).minus(fa);
  const na = normalize(area.weights);
  const nc = normalize(cons.weights);
  for (const id of new Set([...Object.keys(na), ...Object.keys(nc)])) {
    w.weights[id] = (na[id] ?? ZERO).times(fa).plus((nc[id] ?? ZERO).times(fc));
  }
  for (const a of apts) w.basis[a.id] = `${area.basis[a.id] ?? '–'} / ${cons.basis[a.id] ?? '–'}`;
  w.totalBasis = `${area.totalBasis} / ${cons.totalBasis} (${fmtNum(base)} % Grundkosten)`;
  return w;
}

/** E. Manuelle Verteilung – Beträge je Wohnung; Summe muss dem Rechnungsbetrag entsprechen. */
export function calculateManualShare(apts: Apartment[], values: Record<string, string>, amount: Decimal): Weights {
  const w = empty();
  let sum = ZERO;
  let landlord = parseNum(values[LANDLORD]) ?? ZERO;
  for (const a of apts) {
    const v = parseNum(values[a.id]) ?? ZERO;
    if (a.vacant) {
      landlord = landlord.plus(v);
      w.weights[a.id] = ZERO;
    } else w.weights[a.id] = v;
    w.basis[a.id] = 'manuell';
    sum = sum.plus(v);
  }
  w.weights[LANDLORD] = landlord;
  sum = sum.plus(parseNum(values[LANDLORD]) ?? ZERO);
  w.totalBasis = 'manuell';
  if (!sum.equals(amount)) w.errors.push(`Summe der Beträge (${fmtNum(sum)} €) ≠ Rechnungsbetrag (${fmtNum(amount)} €).`);
  if (Object.values(w.weights).some((v) => v.lt(0))) w.errors.push('Negative Beträge sind nicht zulässig.');
  return w;
}

/** F. Individuelle Verteilung – Prozent je Wohnung; Summe muss 100 % ergeben. */
export function calculateCustomPercentageShare(apts: Apartment[], values: Record<string, string>): Weights {
  const w = empty();
  let sum = ZERO;
  let landlord = parseNum(values[LANDLORD]) ?? ZERO;
  for (const a of apts) {
    const v = parseNum(values[a.id]) ?? ZERO;
    if (a.vacant) {
      landlord = landlord.plus(v);
      w.weights[a.id] = ZERO;
    } else w.weights[a.id] = v;
    w.basis[a.id] = `${fmtNum(v, 4)} %`;
    sum = sum.plus(v);
  }
  w.weights[LANDLORD] = landlord;
  sum = sum.plus(parseNum(values[LANDLORD]) ?? ZERO);
  w.totalBasis = '100 %';
  if (!sum.equals(100)) w.errors.push(`Summe der Prozentsätze ist ${fmtNum(sum, 4)} % statt 100 %.`);
  if (Object.values(w.weights).some((v) => v.lt(0))) w.errors.push('Negative Prozentsätze sind nicht zulässig.');
  return w;
}

// ---------------------------------------------------------------------------
// Rundung
// ---------------------------------------------------------------------------

/**
 * Rundet exakte Anteile auf Cent, sodass die Summe exakt `amount` ergibt
 * (Methode der größten Reste). Bei gleichem Rest gewinnt der Empfänger,
 * der zuerst in `order` steht – deterministisch.
 */
export function reconcileRoundingDifferences(
  amount: Decimal,
  exact: Record<string, Decimal>,
  order: string[],
): Record<string, Decimal> {
  const sign = amount.isNegative() ? -1 : 1;
  const totalCents = amount.abs().times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const ids = order.filter((id) => id in exact);
  const rows = ids.map((id, idx) => {
    const cents = exact[id].abs().times(100);
    const floor = cents.floor();
    return { id, idx, floor, frac: cents.minus(floor) };
  });
  let remainder = totalCents.minus(rows.reduce((s, r) => s.plus(r.floor), ZERO)).toNumber();
  const ranked = [...rows].sort((a, b) => b.frac.comparedTo(a.frac) || a.idx - b.idx);
  const out: Record<string, Decimal> = {};
  for (const r of rows) out[r.id] = r.floor;
  for (let i = 0; remainder > 0 && ranked.length > 0; i++, remainder--) {
    const r = ranked[i % ranked.length];
    out[r.id] = out[r.id].plus(1);
  }
  for (const id of Object.keys(out)) out[id] = out[id].div(100).times(sign);
  return out;
}

// ---------------------------------------------------------------------------
// Kostenart berechnen
// ---------------------------------------------------------------------------

export interface ExpenseResult {
  expense: Expense;
  amount: Decimal;
  ok: boolean;
  errors: string[];
  warnings: string[];
  totalBasis: string;
  basis: Record<string, string>;
  /** Gerundete Anteile je Wohnung (nur vermietete Wohnungen erhalten Anteile > 0). */
  shares: Record<string, Decimal>;
  tenantTotal: Decimal;
  landlordShare: Decimal;
  distributed: Decimal;
  difference: Decimal;
  methodLabel: string;
  /** false = Betrag noch nicht eingetragen (Position erscheint nicht auf der Abrechnung). */
  entered: boolean;
  /** Nur bei "Voller Betrag je Wohnung": eingegebener Betrag je Wohnung. */
  unitAmount?: Decimal;
}

export function billingPeriod(b: Building): Period | null {
  return toPeriod(b.periodStart, b.periodEnd);
}

export function calculateExpense(expense: Expense, data: AppData): ExpenseResult {
  const { apartments, settings, building } = data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = parseNum(expense.amount);
  const amount = (parsed ?? ZERO).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const res: ExpenseResult = {
    expense,
    amount,
    ok: false,
    errors,
    warnings,
    totalBasis: '',
    basis: {},
    shares: {},
    tenantTotal: ZERO,
    landlordShare: ZERO,
    distributed: ZERO,
    difference: amount,
    methodLabel: METHOD_SHORT[expense.method] ?? expense.method,
    entered: expense.amount.trim() !== '',
  };

  // Leerer Betrag = noch nicht erfasst: kein Fehler, keine Verteilung, nicht auf der Abrechnung.
  if (!res.entered) {
    for (const a of apartments) res.shares[a.id] = ZERO;
    res.difference = ZERO;
    res.ok = true;
    return res;
  }

  if (!expense.name.trim()) warnings.push('Bezeichnung fehlt.');
  if (parsed === null) errors.push('Betrag fehlt oder ist ungültig.');
  else if (!parsed.equals(amount)) warnings.push('Betrag wurde auf 2 Nachkommastellen gerundet.');
  if (!expense.method) errors.push('Kein Verteilungsschlüssel gewählt.');

  const bp = billingPeriod(building);
  const period =
    toPeriod(expense.periodStart, expense.periodEnd) ??
    (expense.periodStart || expense.periodEnd ? null : bp);
  if (!period) errors.push('Abrechnungszeitraum der Kostenart ist ungültig.');
  else if (bp && (period.start !== bp.start || period.end !== bp.end))
    warnings.push(
      `Zeitraum ${fmtDate(isoFromDay(period.start))}–${fmtDate(isoFromDay(period.end))} weicht vom Abrechnungszeitraum ab.`,
    );

  const cat = categoryByKey(expense.category);
  if (cat && !cat.recoverable && expense.recoverable)
    warnings.push(`Prüfen: ${cat.hint ?? 'möglicherweise nicht umlagefähig.'}`);
  if (
    (expense.category === 'heizung' || expense.category === 'warmwasser') &&
    !['heating', 'consumption'].includes(expense.method)
  )
    warnings.push('HeizkostenV: Heiz-/Warmwasserkosten müssen überwiegend nach Verbrauch verteilt werden.');

  if (apartments.length === 0) errors.push('Keine Wohnungen angelegt.');
  if (errors.length || !period) return res;

  const order = [...apartments.map((a) => a.id), LANDLORD];

  if (!expense.recoverable) {
    warnings.push('Nicht umlagefähig – Betrag trägt vollständig der Vermieter.');
    res.totalBasis = '–';
    for (const a of apartments) {
      res.shares[a.id] = ZERO;
      res.basis[a.id] = 'nicht umlagefähig';
    }
    res.landlordShare = amount;
    res.distributed = amount;
    res.difference = ZERO;
    res.ok = true;
    return res;
  }

  // Voller Betrag je Wohnung: jede vermietete Wohnung trägt den eingegebenen Betrag unverändert.
  if (expense.method === 'flat') {
    let count = 0;
    for (const a of apartments) {
      const occ = occupiedDays(a, period) > 0;
      res.shares[a.id] = occ ? amount : ZERO;
      res.basis[a.id] = occ ? '–' : 'Leerstand';
      if (occ) count++;
    }
    res.unitAmount = amount;
    res.amount = amount.times(count);
    res.totalBasis = '–';
    res.tenantTotal = res.amount;
    res.distributed = res.amount;
    res.difference = ZERO;
    res.ok = true;
    return res;
  }

  let w: Weights;
  switch (expense.method) {
    case 'area':
      w = calculateAreaShare(apartments, period, building.totalArea);
      break;
    case 'persons':
      w = calculatePersonShare(apartments, period, settings);
      break;
    case 'units':
      w = calculateUnitShare(apartments, period, expense.includeVacantUnits);
      break;
    case 'consumption':
      w = calculateConsumptionShare(apartments, period, expense.values, expense.consumptionUnit);
      break;
    case 'heating':
      w = calculateHeatingShare(apartments, period, expense.values, expense.consumptionUnit, expense.heatingBasePercent, building.totalArea);
      break;
    case 'manual':
      w = calculateManualShare(apartments, expense.values, amount);
      break;
    case 'percentage':
      w = calculateCustomPercentageShare(apartments, expense.values);
      break;
    default:
      errors.push('Unbekannter Verteilungsschlüssel.');
      return res;
  }
  errors.push(...w.errors);
  warnings.push(...w.warnings);
  res.basis = w.basis;
  res.totalBasis = w.totalBasis;
  if (errors.length) return res;

  // Exakte Anteile
  const totalWeight = Object.values(w.weights).reduce((s, v) => s.plus(v), ZERO);
  if (totalWeight.isZero()) {
    errors.push('Summe der Bezugsgrößen ist 0.');
    return res;
  }
  const exact: Record<string, Decimal> = {};
  for (const id of order) exact[id] = amount.times(w.weights[id] ?? ZERO).div(totalWeight);

  const rounded = reconcileRoundingDifferences(amount, exact, order);
  for (const a of apartments) res.shares[a.id] = rounded[a.id] ?? ZERO;
  res.landlordShare = rounded[LANDLORD] ?? ZERO;
  res.tenantTotal = apartments.reduce((s, a) => s.plus(res.shares[a.id]), ZERO);
  res.distributed = res.tenantTotal.plus(res.landlordShare);
  res.difference = amount.minus(res.distributed);
  if (!res.difference.isZero()) errors.push('Verteilte Summe weicht vom Rechnungsbetrag ab.');
  res.ok = errors.length === 0;
  return res;
}

// ---------------------------------------------------------------------------
// Vorauszahlungen & Saldo
// ---------------------------------------------------------------------------

export interface AdvanceMonth {
  key: string; // "YYYY-MM"
  amount: Decimal;
  overridden: boolean;
}

/** Monate (YYYY-MM), die der Mieter innerhalb des Abrechnungszeitraums bewohnt (auch teilweise). */
export function occupiedMonths(apt: Apartment, building: Building): string[] {
  const bp = billingPeriod(building);
  if (!bp) return [];
  const r = occupiedRange(apt, bp);
  if (!r) return [];
  const out: string[] = [];
  const s = isoFromDay(r.start);
  const e = isoFromDay(r.end);
  let y = Number(s.slice(0, 4));
  let m = Number(s.slice(5, 7));
  const ey = Number(e.slice(0, 4));
  const em = Number(e.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** Summe der tatsächlich geleisteten Vorauszahlungen im Abrechnungszeitraum. */
export function calculateAdvancePayments(apt: Apartment, building: Building) {
  const monthly = num(apt.advanceMonthly);
  const months: AdvanceMonth[] = occupiedMonths(apt, building).map((key) => {
    const o = apt.advanceOverrides[key];
    const ov = o !== undefined && o !== '' ? parseNum(o) : null;
    return { key, amount: ov ?? monthly, overridden: ov !== null };
  });
  const total = months.reduce((s, m) => s.plus(m.amount), ZERO).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const paidMonths = months.filter((m) => m.amount.gt(0)).length;
  return { months, total, paidMonths };
}

export type BalanceKind = 'nachzahlung' | 'guthaben' | 'ausgeglichen';

export function calculateFinalBalance(costs: Decimal, advances: Decimal): { balance: Decimal; kind: BalanceKind } {
  const balance = costs.minus(advances);
  return { balance, kind: balance.gt(0) ? 'nachzahlung' : balance.lt(0) ? 'guthaben' : 'ausgeglichen' };
}

export function calculateLandlordVacancyShare(results: ExpenseResult[]): Decimal {
  return results.filter((r) => r.ok).reduce((s, r) => s.plus(r.landlordShare), ZERO);
}

// ---------------------------------------------------------------------------
// Gesamtberechnung
// ---------------------------------------------------------------------------

export interface ApartmentLine {
  result: ExpenseResult;
  share: Decimal;
  basis: string;
}

export interface ApartmentResult {
  apartment: Apartment;
  occupied: boolean;
  occupancy: Period | null;
  lines: ApartmentLine[];
  totalCosts: Decimal;
  advances: ReturnType<typeof calculateAdvancePayments>;
  balance: Decimal;
  kind: BalanceKind;
  personsLabel: string;
}

export interface CalculationResult {
  expenses: ExpenseResult[];
  apartments: ApartmentResult[];
  totals: {
    apartments: number;
    area: Decimal;
    apartmentArea: Decimal;
    occupiedArea: Decimal;
    residents: Decimal;
    expenses: Decimal;
    recoverable: Decimal;
    tenantCosts: Decimal;
    landlordShare: Decimal;
    advances: Decimal;
  };
  warnings: string[];
  deadline: string | null;
}

function duplicateWarnings(expenses: Expense[]): string[] {
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const e of expenses) {
    if (!e.amount.trim()) continue;
    const keys = [
      e.reference.trim() ? `ref:${e.reference.trim().toLowerCase()}` : null,
      `sig:${e.name.trim().toLowerCase()}|${num(e.amount).toFixed(2)}|${e.periodStart}|${e.periodEnd}`,
    ].filter(Boolean) as string[];
    for (const k of keys) {
      if (seen.has(k)) {
        out.push(`Mögliche Doppelerfassung: „${e.name}“ und „${seen.get(k)}“.`);
        break;
      }
      seen.set(k, e.name);
    }
  }
  return out;
}

export function calculateAll(data: AppData): CalculationResult {
  const { building, apartments, expenses, settings } = data;
  const warnings: string[] = [];
  const bp = billingPeriod(building);
  if (!bp) warnings.push('Abrechnungszeitraum ist ungültig oder fehlt.');
  if (!building.landlordName.trim()) warnings.push('Name des Vermieters fehlt.');
  if (!building.street.trim()) warnings.push('Adresse des Gebäudes fehlt.');
  if (apartments.length === 0) warnings.push('Noch keine Wohnungen angelegt.');
  for (const a of apartments) {
    if (!parseNum(a.area)) warnings.push(`Wohnfläche fehlt für „${a.name || 'Wohnung'}“.`);
    if (!a.vacant && !a.tenants.some((t) => t.trim())) warnings.push(`Mietername fehlt für „${a.name}“.`);
    if (!a.vacant && bp && occupiedDays(a, bp) === 0)
      warnings.push(`„${a.name}“: Mietzeitraum liegt außerhalb des Abrechnungszeitraums.`);
  }
  warnings.push(...duplicateWarnings(expenses));

  const results = expenses.map((e) => calculateExpense(e, data));
  if (!results.some((r) => r.entered)) warnings.push('Noch keine Kostenbeträge eingetragen.');
  for (const r of results)
    if (!r.ok) warnings.push(`„${r.expense.name || 'Kostenart'}“ kann nicht berechnet werden: ${r.errors.join(' ')}`);

  const okResults = results.filter((r) => r.ok);
  const aptResults: ApartmentResult[] = apartments.map((a) => {
    const occupancy = bp ? occupiedRange(a, bp) : null;
    const lines: ApartmentLine[] = okResults
      .filter((r) => r.expense.recoverable && r.entered && !r.amount.isZero())
      .map((r) => ({ result: r, share: r.shares[a.id] ?? ZERO, basis: r.basis[a.id] ?? '' }));
    const totalCosts = lines.reduce((s, l) => s.plus(l.share), ZERO);
    const advances = calculateAdvancePayments(a, building);
    const { balance, kind } = calculateFinalBalance(totalCosts, advances.total);
    let personsLabel = '0';
    if (occupancy && bp) {
      const pd = personDays(a, bp, settings);
      personsLabel = fmtNum(pd.div(periodDays(occupancy)));
    }
    return { apartment: a, occupied: !!occupancy, occupancy, lines, totalCosts, advances, balance, kind, personsLabel };
  });

  const sum = (xs: Decimal[]) => xs.reduce((s, v) => s.plus(v), ZERO);
  const occupiedApts = aptResults.filter((r) => r.occupied);

  let deadline: string | null = null;
  if (bp) {
    const end = isoFromDay(bp.end);
    deadline = `${Number(end.slice(0, 4)) + 1}${end.slice(4)}`;
  }

  return {
    expenses: results,
    apartments: aptResults,
    totals: {
      apartments: apartments.length,
      area: Decimal.max(sum(apartments.map((a) => num(a.area))), num(building.totalArea)),
      apartmentArea: sum(apartments.map((a) => num(a.area))),
      occupiedArea: sum(occupiedApts.map((r) => num(r.apartment.area))),
      residents: sum(occupiedApts.map((r) => num(r.apartment.adults).plus(num(r.apartment.children)))),
      expenses: sum(results.map((r) => r.amount)),
      recoverable: sum(okResults.filter((r) => r.expense.recoverable).map((r) => r.amount)),
      tenantCosts: sum(okResults.map((r) => r.tenantTotal)),
      landlordShare: calculateLandlordVacancyShare(results),
      advances: sum(occupiedApts.map((r) => r.advances.total)),
    },
    warnings,
    deadline,
  };
}
