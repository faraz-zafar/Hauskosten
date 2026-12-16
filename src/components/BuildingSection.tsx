import { buildingAddress } from '../lib/address';
import type { AppData, Building } from '../lib/types';
import { TextArea, TextInput, Toggle } from './ui';

export type Update = (fn: (d: AppData) => AppData) => void;

export function BuildingSection({ data, update }: { data: AppData; update: Update }) {
  const b = data.building;
  const set = (patch: Partial<Building>) => update((d) => ({ ...d, building: { ...d.building, ...patch } }));

  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Gebäude</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          <TextInput className="sm:col-span-4" label="Straße" value={b.street} onChange={(v) => set({ street: v })} />
          <TextInput className="sm:col-span-2" label="Hausnummer" value={b.houseNumber} onChange={(v) => set({ houseNumber: v })} />
          <TextInput className="sm:col-span-2" label="PLZ" value={b.postalCode} onChange={(v) => set({ postalCode: v })} numeric />
          <TextInput className="sm:col-span-4" label="Ort" value={b.city} onChange={(v) => set({ city: v })} />
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Vermieter</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextInput label="Name" value={b.landlordName} onChange={(v) => set({ landlordName: v })} />
          <div className="sm:col-span-2">
            <Toggle
              label="Gleiche Adresse wie das Gebäude"
              checked={b.landlordSameAddress}
              onChange={(v) => set({ landlordSameAddress: v })}
              hint={b.landlordSameAddress ? buildingAddress(b) || 'Adresse oben eintragen' : undefined}
            />
          </div>
          {!b.landlordSameAddress && (
            <TextInput label="Anschrift" value={b.landlordAddress} onChange={(v) => set({ landlordAddress: v })} placeholder="Straße Nr., PLZ Ort" />
          )}
          <TextInput label="Kontakt (optional)" value={b.landlordContact} onChange={(v) => set({ landlordContact: v })} placeholder="Telefon / E-Mail" />
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Abrechnung</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <TextInput className="col-span-2 sm:col-span-1" label="Abrechnungsjahr" value={b.billingYear} onChange={(v) => set({ billingYear: v })} numeric />
          <TextInput label="Zeitraum von" type="date" value={b.periodStart} onChange={(v) => set({ periodStart: v })} />
          <TextInput label="Zeitraum bis" type="date" value={b.periodEnd} onChange={(v) => set({ periodEnd: v })} />
          <TextInput
            className="col-span-2 sm:col-span-3"
            label="Zahlungsfrist (Nachzahlung / Erstattung bis)"
            type="date"
            value={b.paymentDeadline}
            onChange={(v) => set({ paymentDeadline: v })}
            hint="Erscheint auf jeder Abrechnung. Leer = „innerhalb von 30 Tagen“."
          />
        </div>
      </div>

      <TextArea label="Bemerkungen auf jeder Abrechnung (optional)" value={b.notes} onChange={(v) => set({ notes: v })} />
    </div>
  );
}
