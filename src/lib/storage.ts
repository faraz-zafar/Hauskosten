import { z } from 'zod';
import type { AppData } from './types';

const str = z.string().catch('');
const strDef = (d: string) => z.string().catch(d);

const ApartmentSchema = z.object({
  id: z.string().min(1),
  name: str,
  floor: str,
  tenants: z.array(z.string()).catch(['']),
  area: str,
  adults: strDef('0'),
  children: strDef('0'),
  residentChanges: z
    .array(z.object({ id: z.string(), from: str, adults: strDef('0'), children: strDef('0') }))
    .catch([]),
  vacant: z.boolean().catch(false),
  occupancyStart: str,
  occupancyEnd: str,
  advanceMonthly: str,
  advanceOverrides: z.record(z.string(), z.string()).catch({}),
});

const ExpenseSchema = z.object({
  id: z.string().min(1),
  name: str,
  group: str,
  fixed: z.boolean().catch(false),
  category: strDef('sonstige'),
  amount: str,
  reference: str,
  invoiceDate: str,
  periodStart: str,
  periodEnd: str,
  method: z.enum(['area', 'persons', 'units', 'consumption', 'heating', 'manual', 'percentage', 'flat']),
  notes: str,
  recoverable: z.boolean().catch(true),
  includeVacantUnits: z.boolean().catch(true),
  heatingBasePercent: strDef('30'),
  consumptionUnit: strDef('m³'),
  values: z.record(z.string(), z.string()).catch({}),
  flatMigrated: z.boolean().optional(),
  migrated: z.array(z.string()).optional(),
});

export const AppDataSchema = z.object({
  version: z.literal(1),
  building: z.object({
    name: str,
    street: str,
    houseNumber: str,
    postalCode: str,
    city: str,
    totalArea: str,
    landlordName: str,
    landlordAddress: str,
    landlordSameAddress: z.boolean().catch(false),
    landlordContact: str,
    landlordIban: str,
    billingYear: str,
    periodStart: str,
    periodEnd: str,
    paymentDeadline: str,
    notes: str,
  }),
  settings: z.object({ childWeight: strDef('1'), vacantPersons: strDef('1') }),
  apartments: z.array(ApartmentSchema),
  expenses: z.array(ExpenseSchema),
});

const KEY = 'nebenkosten-rechner:v2';

export function parseAppData(raw: unknown): AppData {
  return AppDataSchema.parse(raw) as AppData;
}

export function loadData(): AppData | null {
  try {
    const s = localStorage.getItem(KEY);
    return s ? parseAppData(JSON.parse(s)) : null;
  } catch {
    return null;
  }
}

export function saveData(data: AppData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* Speicher voll / privat – ignorieren */
  }
}

export function clearData() {
  localStorage.removeItem(KEY);
}
