import { Minus, Plus } from 'lucide-react';
import { num } from '../lib/engine';
import { fmtNum } from '../lib/format';
import { floorName, isVacantByInput, newApartment } from '../lib/sample';
import type { AppData, Apartment } from '../lib/types';
import type { Update } from './BuildingSection';
import { Badge, Button, Card, TextInput } from './ui';

const fieldCls =
  'h-10 w-full rounded-lg border border-slate-300 px-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900/20';

export function ApartmentsSection({ data, update }: { data: AppData; update: Update }) {
  /** Änderung übernehmen; Leerstand ergibt sich automatisch (kein Name und 0 Personen). */
  const setApt = (id: string, patch: Partial<Apartment>) =>
    update((d) => ({
      ...d,
      apartments: d.apartments.map((a) => {
        if (a.id !== id) return a;
        const next = { ...a, ...patch };
        return { ...next, vacant: isVacantByInput(next) };
      }),
    }));

  const setCount = (n: number) => {
    const target = Math.max(0, Math.min(50, n));
    const current = data.apartments.length;
    if (target > current) {
      const added = Array.from({ length: target - current }, (_, i) => newApartment({ ...floorName(current + i) }));
      update((d) => ({ ...d, apartments: [...d.apartments, ...added] }));
    } else if (target < current) {
      const removed = data.apartments.slice(target);
      const hasData = removed.some((a) => a.tenants.some((t) => t.trim()) || a.area.trim() || a.advanceMonthly.trim());
      if (hasData && !confirm(`${removed.map((a) => `„${a.name}“`).join(', ')} mit allen Angaben entfernen?`)) return;
      const ids = new Set(removed.map((a) => a.id));
      update((d) => ({
        ...d,
        apartments: d.apartments.filter((a) => !ids.has(a.id)),
        expenses: d.expenses.map((e) => {
          const values = { ...e.values };
          for (const id of ids) delete values[id];
          return { ...e, values };
        }),
      }));
    }
  };

  const sumArea = data.apartments.reduce((s, a) => s.plus(num(a.area)), num('0'));
  const buildingArea = num(data.building.totalArea);
  const unassigned = buildingArea.minus(sumArea);
  const occupiedArea = data.apartments.filter((a) => !a.vacant).reduce((s, a) => s.plus(num(a.area)), num('0'));

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-white p-3">
        <TextInput
          label="Gesamtwohnfläche des Gebäudes"
          value={data.building.totalArea}
          onChange={(v) => update((d) => ({ ...d, building: { ...d.building, totalArea: v } }))}
          numeric
          suffix="m²"
          placeholder="z. B. 320"
          hint="Fläche, die keiner Wohnung zugeordnet ist, trägt der Vermieter."
        />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl bg-white p-3">
        <span className="text-[15px] font-medium">Anzahl Wohnungen im Gebäude</span>
        <div className="flex items-center gap-1">
          <Button size="sm" aria-label="Eine Wohnung weniger" onClick={() => setCount(data.apartments.length - 1)} disabled={data.apartments.length === 0}>
            <Minus className="size-4" />
          </Button>
          <input
            aria-label="Anzahl Wohnungen"
            inputMode="numeric"
            value={data.apartments.length}
            onChange={(e) => setCount(Number(e.target.value.replace(/[^0-9]/g, '') || 0))}
            className="h-9 w-12 rounded-lg border border-slate-300 text-center font-semibold tabular focus:outline-none focus:ring-2 focus:ring-slate-900/20"
          />
          <Button size="sm" aria-label="Eine Wohnung mehr" onClick={() => setCount(data.apartments.length + 1)}>
            <Plus className="size-4" />
          </Button>
        </div>
      </div>

      {data.apartments.length > 0 && (
        <>
          <p className="px-1 text-xs text-slate-500">
            Berechnet wird mit Personen + Kinder. Eine Wohnung ohne Namen und ohne Personen gilt als Leerstand – ihren Anteil trägt der Vermieter.
          </p>
          <div className="rounded-xl bg-white px-3 py-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Summe Wohnungen</span>
              <span className="font-semibold tabular">{fmtNum(sumArea)} m²</span>
            </div>
            {buildingArea.gt(0) && (
              <div className="flex justify-between">
                <span className="text-slate-500">Nicht zugeordnet (trägt Vermieter)</span>
                <span className={`font-semibold tabular ${unassigned.lt(0) ? 'text-red-700' : ''}`}>{fmtNum(unassigned)} m²</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-500">davon vermietet</span>
              <span className="font-semibold tabular">{fmtNum(occupiedArea)} m²</span>
            </div>
            {unassigned.lt(0) && <p className="mt-1 text-xs text-red-700">Die Wohnungen sind größer als die Gesamtwohnfläche – bitte prüfen.</p>}
          </div>
        </>
      )}

      {data.apartments.map((a, idx) => {
        const residents = num(a.adults).plus(num(a.children));
        return (
          <Card key={a.id} className="p-0">
            <div className="flex items-center gap-2 px-3 pt-3">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {a.name || `Wohnung ${idx + 1}`}
              </span>
              {a.vacant ? <Badge tone="orange">Leerstand</Badge> : <span className="text-xs text-slate-500">{fmtNum(residents)} Pers. gesamt</span>}
            </div>
            <div className="grid grid-cols-2 items-end gap-2 p-3 pt-1.5">
              <label className="col-span-2 min-w-0">
                <span className="mb-1 block text-xs text-slate-500">Name</span>
                <input
                  value={a.tenants[0] ?? ''}
                  placeholder="Name (leer = Leerstand)"
                  onChange={(e) => setApt(a.id, { tenants: [e.target.value] })}
                  className={fieldCls}
                />
              </label>
              <Num label="Anzahl Erwachsener" value={a.adults} onChange={(v) => setApt(a.id, { adults: v })} integer />
              <Num label="Anzahl Kinder" value={a.children} onChange={(v) => setApt(a.id, { children: v })} integer />
              <Num label="Wohnfläche (m²)" value={a.area} onChange={(v) => setApt(a.id, { area: v })} />
              <Num label="Vorauszahlung/Monat (€)" value={a.advanceMonthly} onChange={(v) => setApt(a.id, { advanceMonthly: v })} />
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function Num({ label, value, onChange, integer }: { label: string; value: string; onChange: (v: string) => void; integer?: boolean }) {
  return (
    <label className="min-w-0">
      <span className="mb-1 block truncate text-xs text-slate-500">{label}</span>
      <input
        aria-label={label}
        inputMode={integer ? 'numeric' : 'decimal'}
        value={value}
        placeholder="0"
        onChange={(e) => onChange(integer ? e.target.value.replace(/[^0-9]/g, '') : e.target.value)}
        className={`${fieldCls} text-right tabular`}
      />
    </label>
  );
}
