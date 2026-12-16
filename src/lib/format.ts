import Decimal from 'decimal.js';

/** Gruppiert "1234567.89" deutsch zu "1.234.567,89". */
function germanize(fixed: string): string {
  const neg = fixed.startsWith('-');
  const [int, frac] = (neg ? fixed.slice(1) : fixed).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-' : '') + grouped + (frac !== undefined ? ',' + frac : '');
}

/** Geldbetrag: "1.234,56 €" (immer zwei Nachkommastellen). */
export function fmtEUR(d: Decimal | null | undefined): string {
  if (!d) return '–';
  const v = d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return germanize((v.isZero() ? new Decimal(0) : v).toFixed(2)) + ' €';
}

/** Zahl mit höchstens `max` Nachkommastellen, nachfolgende Nullen entfernt. */
export function fmtNum(d: Decimal | number | null | undefined, max = 2): string {
  if (d === null || d === undefined) return '–';
  const v = new Decimal(d).toDecimalPlaces(max, Decimal.ROUND_HALF_UP);
  let s = v.toFixed(max);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return germanize(s);
}

/** "2025-04-01" -> "01.04.2025" */
export function fmtDate(iso: string | undefined | null): string {
  if (!iso) return '–';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

export function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
/** "2025-04" -> "Apr 2025" */
export function fmtMonth(key: string): string {
  const [y, m] = key.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

/** Dateiname-sicher. */
export function slug(s: string): string {
  return (
    s
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
      .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue')
      .replace(/ß/g, 'ss')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'Wohnung'
  );
}
