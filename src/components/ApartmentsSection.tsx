import { ChevronDown, Copy, Minus, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { num } from '../lib/engine';
import { fmtNum } from '../lib/format';
import { newApartment, uid } from '../lib/sample';
import type { Apartment } from '../lib/types';
import type { Update } from './BuildingSection';
import { Badge, Button, Card, NumInput, TextInput, Toggle } from './ui';
import type { AppData } from '../lib/types';

export function ApartmentsSection({ data, update }: { data: AppData; update: Update }) {
  const [openId, setOpenId] = useState<string | null>(null);

  const setApt = (id: string, patch: Partial<Apartment>) =>
    update((d) => ({ ...d, apartments: d.apartments.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));

  const add = () => {
    const a = newApartment({
      name: `Wohnung ${data.apartments.length + 1}`,
      occupancyStart: data.building.periodStart,
      occupancyEnd: data.building.periodEnd,
    });
    update((d) => ({ ...d, apartments: [...d.apartments, a] }));
    setOpenId(a.id);
  };

  const setCount = (n: number) => {
    const target = Math.max(0, Math.min(50, n));
    const current = data.apartments.length;
    if (target > current) {
      const added = Array.from({ length: target - current }, (_, i) =>
        newApartment({
          name: `Wohnung ${current + i + 1}`,
          occupancyStart: data.building.periodStart,
          occupancyEnd: data.building.periodEnd,
        }),
      );
      update((d) => ({ ...d, apartments: [...d.apartments, ...added] }));
    } else if (target < current) {
      const removed = data.apartments.slice(target);
      const hasData = removed.some((a) => a.tenants.some((t) => t.trim()) || a.area.trim());
      if (hasData && !confirm(`${removed.map((a) => `„${a.name}“`).join(', ')} mit allen Angaben entfernen?`)) return;
      const ids = new Set(removed.map((a) => a.id));
      update((d) => ({ ...d, apartments: d.apartments.filter((a) => !ids.has(a.id)) }));
    }
  };

  const duplicate = (a: Apartment) => {
    const copy = { ...a, id: uid(), name: `${a.name} (Kopie)`, residentChanges: a.residentChanges.map((c) => ({ ...c, id: uid() })) };
    update((d) => {
      const i = d.apartments.findIndex((x) => x.id === a.id);
      const apartments = [...d.apartments];
      apartments.splice(i + 1, 0, copy);
      return { ...d, apartments };
    });
    setOpenId(copy.id);
  };

  const remove = (a: Apartment) => {
    if (!confirm(`„${a.name}“ wirklich löschen?`)) return;
    update((d) => ({
      ...d,
      apartments: d.apartments.filter((x) => x.id !== a.id),
      expenses: d.expenses.map((e) => {
        const values = { ...e.values };
        delete values[a.id];
        return { ...e, values };
      }),
    }));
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
          hint="Fläche, die keiner Wohnung zugeordnet ist (z. B. Leerstand), trägt der Vermieter."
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
        <p className="px-1 text-xs text-slate-500">
          Je Wohnung: Name, Anzahl Personen und Wohnfläche. Über ⌄ weitere Angaben (Einzug/Auszug, Kinder, Leerstand, Vorauszahlung).
        </p>
      )}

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

      {data.apartments.map((a, idx) => {
        const open = openId === a.id;
        const residents = num(a.adults).plus(num(a.children));
        return (
          <Card key={a.id} className="p-0">
            <div className="flex items-center gap-2 px-3 pt-3">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {idx + 1}. {a.name || 'Wohnung'}
              </span>
              {a.vacant && <Badge tone="orange">Leerstand</Badge>}
            </div>
            <div className="grid grid-cols-[1fr_1fr_2.5rem] items-end gap-2 p-3 pt-1.5">
              <label className="col-span-3 min-w-0">
                <span className="mb-1 block text-xs text-slate-500">Name</span>
                <input
                  value={a.tenants[0] ?? ''}
                  placeholder={a.vacant ? 'leer' : 'Name'}
                  onChange={(e) => setApt(a.id, { tenants: [e.target.value, ...a.tenants.slice(1)] })}
                  className="h-10 w-full rounded-lg border border-slate-300 px-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                />
              </label>
              <label>
                <span className="mb-1 block text-xs text-slate-500">Anzahl Personen</span>
                <input
                  inputMode="numeric"
                  value={a.vacant ? '0' : fmtNum(residents)}
                  disabled={a.vacant}
                  onChange={(e) => {
                    // Gesamtzahl eingeben: Kinder bleiben erhalten, Rest = Erwachsene
                    const total = num(e.target.value.replace(/[^0-9]/g, '') || '0');
                    const kids = num(a.children);
                    const adults = total.minus(kids).lt(0) ? total : total.minus(kids);
                    setApt(a.id, { adults: adults.toString(), children: total.minus(kids).lt(0) ? '0' : a.children });
                  }}
                  className="h-10 w-full rounded-lg border border-slate-300 px-2 text-right tabular focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:bg-slate-100"
                />
              </label>
              <label>
                <span className="mb-1 block text-xs text-slate-500">Wohnfläche (m²)</span>
                <input
                  inputMode="decimal"
                  value={a.area}
                  onChange={(e) => setApt(a.id, { area: e.target.value })}
                  placeholder="0"
                  className="h-10 w-full rounded-lg border border-slate-300 px-2 text-right tabular focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                />
              </label>
              <Button variant="ghost" size="sm" className="h-10 px-0" aria-label={open ? 'Details schließen' : 'Details bearbeiten'} onClick={() => setOpenId(open ? null : a.id)}>
                <ChevronDown className={`size-5 transition-transform ${open ? 'rotate-180' : ''}`} />
              </Button>
            </div>

            {open && (
              <div className="space-y-4 border-t border-slate-100 p-4">
                <div className="grid grid-cols-2 gap-3">
                  <TextInput label="Bezeichnung" value={a.name} onChange={(v) => setApt(a.id, { name: v })} placeholder="z. B. Erdgeschoss" />
                  <TextInput label="Etage / Lage" value={a.floor} onChange={(v) => setApt(a.id, { floor: v })} placeholder="EG, 1. OG …" />
                  <TextInput label="Wohnfläche" value={a.area} onChange={(v) => setApt(a.id, { area: v })} numeric suffix="m²" />
                </div>

                <Toggle
                  label="Leerstand (ganzer Zeitraum)"
                  checked={a.vacant}
                  onChange={(v) => setApt(a.id, { vacant: v })}
                  hint="Bleibt in der Gebäudeberechnung – den Anteil trägt der Vermieter."
                />

                {!a.vacant && (
                  <>
                    <div className="space-y-2">
                      <div className="text-sm font-medium text-slate-700">Mieter</div>
                      {a.tenants.map((t, i) => (
                        <div key={i} className="flex gap-2">
                          <input
                            aria-label={`Mieter ${i + 1}`}
                            value={t}
                            placeholder="Name"
                            onChange={(e) => setApt(a.id, { tenants: a.tenants.map((x, j) => (j === i ? e.target.value : x)) })}
                            className="h-11 w-full rounded-xl border border-slate-300 px-3 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                          />
                          {a.tenants.length > 1 && (
                            <Button variant="ghost" aria-label="Mieter entfernen" onClick={() => setApt(a.id, { tenants: a.tenants.filter((_, j) => j !== i) })}>
                              <X className="size-4" />
                            </Button>
                          )}
                        </div>
                      ))}
                      <Button size="sm" variant="ghost" onClick={() => setApt(a.id, { tenants: [...a.tenants, ''] })}>
                        <UserPlus className="size-4" /> Weiteren Mieter hinzufügen
                      </Button>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <TextInput label="Erwachsene" value={a.adults} onChange={(v) => setApt(a.id, { adults: v })} numeric />
                      <TextInput label="Kinder" value={a.children} onChange={(v) => setApt(a.id, { children: v })} numeric />
                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-medium text-slate-700">Gesamt</span>
                        <span className="flex h-11 items-center justify-end rounded-xl bg-slate-100 px-3 font-semibold tabular">{fmtNum(residents)}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <TextInput label="Einzug / Beginn" type="date" value={a.occupancyStart} onChange={(v) => setApt(a.id, { occupancyStart: v })} />
                      <TextInput label="Auszug / Ende" type="date" value={a.occupancyEnd} onChange={(v) => setApt(a.id, { occupancyEnd: v })} />
                    </div>
                    <p className="-mt-2 text-xs text-slate-500">
                      Tage außerhalb der Mietzeit gelten als Leerstand und werden dem Vermieter zugerechnet.
                    </p>
                    <TextInput
                      label="Monatliche Vorauszahlung"
                      value={a.advanceMonthly}
                      onChange={(v) => setApt(a.id, { advanceMonthly: v })}
                      numeric
                      suffix="€"
                      hint="Abweichende Monate unter „Vorauszahlungen“ anpassen."
                    />

                    <div className="space-y-2">
                      <div className="text-sm font-medium text-slate-700">Änderung der Personenzahl im Jahr</div>
                      {a.residentChanges.map((c) => (
                        <div key={c.id} className="grid grid-cols-[1fr_4.5rem_4.5rem_auto] items-end gap-2">
                          <TextInput
                            label="ab"
                            type="date"
                            value={c.from}
                            onChange={(v) => setApt(a.id, { residentChanges: a.residentChanges.map((x) => (x.id === c.id ? { ...x, from: v } : x)) })}
                          />
                          <div>
                            <div className="mb-1 text-sm font-medium text-slate-700">Erw.</div>
                            <NumInput
                              ariaLabel="Erwachsene"
                              value={c.adults}
                              onChange={(v) => setApt(a.id, { residentChanges: a.residentChanges.map((x) => (x.id === c.id ? { ...x, adults: v } : x)) })}
                            />
                          </div>
                          <div>
                            <div className="mb-1 text-sm font-medium text-slate-700">Kinder</div>
                            <NumInput
                              ariaLabel="Kinder"
                              value={c.children}
                              onChange={(v) => setApt(a.id, { residentChanges: a.residentChanges.map((x) => (x.id === c.id ? { ...x, children: v } : x)) })}
                            />
                          </div>
                          <Button variant="ghost" aria-label="Änderung entfernen" onClick={() => setApt(a.id, { residentChanges: a.residentChanges.filter((x) => x.id !== c.id) })}>
                            <X className="size-4" />
                          </Button>
                        </div>
                      ))}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setApt(a.id, { residentChanges: [...a.residentChanges, { id: uid(), from: '', adults: a.adults, children: a.children }] })
                        }
                      >
                        <Plus className="size-4" /> Änderung hinzufügen (z. B. Geburt, Auszug)
                      </Button>
                    </div>
                  </>
                )}

                <div className="flex gap-2 border-t border-slate-100 pt-3">
                  <Button size="sm" variant="ghost" onClick={() => duplicate(a)}>
                    <Copy className="size-4" /> Duplizieren
                  </Button>
                  <Button size="sm" variant="danger" className="ml-auto" onClick={() => remove(a)}>
                    <Trash2 className="size-4" /> Löschen
                  </Button>
                </div>
              </div>
            )}
          </Card>
        );
      })}

      <Button variant="primary" size="lg" className="w-full" onClick={add}>
        <Plus className="size-5" /> Wohnung hinzufügen
      </Button>
    </div>
  );
}
