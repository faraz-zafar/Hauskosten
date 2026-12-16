/** Alle Datumswerte als ISO-String "YYYY-MM-DD". Alle Geldbeträge/Zahlen als String (verlustfrei, Decimal.js). */

export type AllocationMethod =
  | 'area' // Nach Wohnfläche
  | 'persons' // Nach Personen
  | 'units' // Nach Wohneinheiten
  | 'consumption' // Nach Verbrauch
  | 'heating' // Heizkosten nach HeizkostenV (Grundkosten Fläche + Verbrauch)
  | 'manual' // Manuelle Verteilung (Beträge)
  | 'percentage' // Individuelle Verteilung (Prozent)
  | 'flat'; // Fester Betrag je Wohnung – voller Betrag, nicht aufgeteilt

export interface Building {
  name: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  /** Gesamtwohnfläche des Gebäudes (m²). Nicht Wohnungen zugeordnete Fläche trägt der Vermieter. */
  totalArea: string;
  landlordName: string;
  landlordAddress: string;
  /** Vermieter wohnt unter der Adresse des Gebäudes. */
  landlordSameAddress: boolean;
  landlordContact: string;
  landlordIban: string;
  billingYear: string;
  periodStart: string;
  periodEnd: string;
  /** Zahlungsfrist für Nachzahlung / Erstattung (ISO-Datum, optional). */
  paymentDeadline: string;
  notes: string;
}

export interface Settings {
  /** Gewichtung eines Kindes bei Personenschlüssel (Standard 1 = volle Person). */
  childWeight: string;
  /** Fiktive Personenzahl für Leerstand (Anteil trägt der Vermieter). */
  vacantPersons: string;
}

export interface ResidentChange {
  id: string;
  /** Ab diesem Datum gilt die neue Personenzahl. */
  from: string;
  adults: string;
  children: string;
}

export interface Apartment {
  id: string;
  name: string;
  floor: string;
  tenants: string[];
  area: string;
  adults: string;
  children: string;
  residentChanges: ResidentChange[];
  vacant: boolean;
  occupancyStart: string;
  occupancyEnd: string;
  advanceMonthly: string;
  /** Abweichende Zahlungen je Monat: Schlüssel "YYYY-MM" -> Betrag ("0" = nicht gezahlt). */
  advanceOverrides: Record<string, string>;
}

export interface Expense {
  id: string;
  name: string;
  /** Gruppe für Zwischensummen ("betriebskosten", "muell", "wasser") oder "" = Einzelposition. */
  group: string;
  /** Feste Position aus der Vorlage – kann leer bleiben, aber nicht gelöscht werden. */
  fixed: boolean;
  category: string;
  amount: string;
  reference: string;
  invoiceDate: string;
  periodStart: string;
  periodEnd: string;
  method: AllocationMethod;
  notes: string;
  /** Umlagefähig nach BetrKV? false = trägt vollständig der Vermieter. */
  recoverable: boolean;
  /** Bei "Nach Wohneinheiten": Leerstand im Nenner mitzählen (Anteil trägt Vermieter). */
  includeVacantUnits: boolean;
  /** Heizkosten: Grundkostenanteil in Prozent (HeizkostenV: 30–50 %). */
  heatingBasePercent: string;
  consumptionUnit: string;
  /** Werte je Wohnung (Verbrauch, Betrag oder Prozent). Schlüssel "landlord" = Vermieteranteil. */
  values: Record<string, string>;
  /** Interne Markierung (alt): Thermenwartung wurde einmalig auf "voller Betrag" umgestellt. */
  flatMigrated?: boolean;
  /** Interne Markierung: bereits angewendete einmalige Umstellungen des Verteilungsschlüssels. */
  migrated?: string[];
}

export interface AppData {
  version: 1;
  building: Building;
  settings: Settings;
  apartments: Apartment[];
  expenses: Expense[];
}

export const LANDLORD = 'landlord';
