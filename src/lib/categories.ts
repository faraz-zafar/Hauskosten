import type { AllocationMethod } from './types';

export interface Category {
  key: string;
  label: string;
  english: string;
  suggested: AllocationMethod;
  /** Umlagefähig nach BetrKV (Standardannahme, vom Vermieter prüfbar). */
  recoverable: boolean;
  hint?: string;
}

export const CATEGORIES: Category[] = [
  { key: 'grundsteuer', label: 'Grundsteuer', english: 'Property tax', suggested: 'area', recoverable: true },
  { key: 'frischwasser', label: 'Frischwasser', english: 'Water', suggested: 'persons', recoverable: true },
  { key: 'abwasser', label: 'Abwassergebühr', english: 'Wastewater', suggested: 'consumption', recoverable: true },
  { key: 'niederschlag', label: 'Niederschlagswasser', english: 'Rainwater drainage', suggested: 'area', recoverable: true },
  { key: 'muell', label: 'Müllabfuhr', english: 'Garbage collection', suggested: 'persons', recoverable: true },
  { key: 'allgemeinstrom', label: 'Allgemeinstrom', english: 'Common electricity', suggested: 'area', recoverable: true },
  { key: 'gebaeudeversicherung', label: 'Wohngebäudeversicherung', english: 'Building insurance', suggested: 'area', recoverable: true },
  { key: 'haftpflicht', label: 'Haftpflichtversicherung', english: 'Liability insurance', suggested: 'area', recoverable: true },
  { key: 'reinigung', label: 'Gebäudereinigung', english: 'Cleaning', suggested: 'area', recoverable: true },
  { key: 'winterdienst', label: 'Winterdienst', english: 'Winter service', suggested: 'area', recoverable: true },
  { key: 'strassenreinigung', label: 'Straßenreinigung', english: 'Street cleaning', suggested: 'area', recoverable: true },
  { key: 'entwaesserung', label: 'Entwässerung', english: 'Drainage', suggested: 'area', recoverable: true },
  { key: 'garten', label: 'Gartenpflege', english: 'Garden maintenance', suggested: 'area', recoverable: true },
  {
    key: 'heizung',
    label: 'Heizkosten',
    english: 'Heating',
    suggested: 'heating',
    recoverable: true,
    hint: 'HeizkostenV: mind. 50–70 % nach Verbrauch verteilen.',
  },
  {
    key: 'warmwasser',
    label: 'Warmwasser',
    english: 'Hot water',
    suggested: 'heating',
    recoverable: true,
    hint: 'HeizkostenV: mind. 50–70 % nach Verbrauch verteilen.',
  },
  { key: 'wartung_heizung', label: 'Thermenwartung', english: 'Boiler maintenance', suggested: 'area', recoverable: true },
  { key: 'schornstein', label: 'Schornsteinfeger', english: 'Chimney cleaning', suggested: 'area', recoverable: true },
  { key: 'aufzug', label: 'Aufzugskosten', english: 'Lift maintenance', suggested: 'area', recoverable: true },
  { key: 'sonstige', label: 'Sonstige Betriebskosten', english: 'Other operating costs', suggested: 'area', recoverable: true },
  {
    key: 'reparatur',
    label: 'Instandhaltung / Reparatur',
    english: 'Repairs',
    suggested: 'area',
    recoverable: false,
    hint: 'Reparaturen sind keine Betriebskosten (§ 1 Abs. 2 BetrKV).',
  },
  {
    key: 'verwaltung',
    label: 'Verwaltungskosten',
    english: 'Administration',
    suggested: 'area',
    recoverable: false,
    hint: 'Verwaltungskosten sind nicht umlagefähig (§ 1 Abs. 2 BetrKV).',
  },
];

export const categoryByKey = (key: string) => CATEGORIES.find((c) => c.key === key);

export const METHOD_LABELS: Record<AllocationMethod, string> = {
  area: 'Nach Wohnfläche',
  persons: 'Nach Personen',
  units: 'Nach Wohneinheiten',
  consumption: 'Nach Verbrauch',
  heating: 'Heizkosten (HeizkostenV)',
  manual: 'Manuelle Verteilung',
  percentage: 'Individuelle Verteilung (%)',
  flat: 'Voller Betrag je Wohnung (nicht aufgeteilt)',
};

/** Kurzform für Tabellen/PDF. */
export const METHOD_SHORT: Record<AllocationMethod, string> = {
  area: 'Wohnfläche',
  persons: 'Personen',
  units: 'Wohneinheiten',
  consumption: 'Verbrauch',
  heating: 'HeizkostenV',
  manual: 'Manuell',
  percentage: 'Prozent',
  flat: 'voller Betrag',
};

/** Kostengruppen mit Zwischensumme auf der Abrechnung. */
export const GROUPS: { key: string; label: string; total: string; short: string }[] = [
  { key: 'betriebskosten', label: 'Betriebskosten', total: 'Total Betriebskosten', short: 'Betriebskosten' },
  { key: 'muell', label: 'Müllabfuhrgebühr', total: 'Müllabfuhrgebühr', short: 'Müllabfuhr' },
  { key: 'wasser', label: 'Wasserabrechnung', total: 'Total Wasserabrechnung', short: 'Wasser' },
];
export const groupByKey = (key: string) => GROUPS.find((g) => g.key === key);
