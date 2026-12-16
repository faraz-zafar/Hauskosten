import { AlertTriangle, CheckCircle2, Circle, Copy, Plus, Trash2, XCircle } from 'lucide-react';
import { useState } from 'react';
import Decimal from 'decimal.js';
import { CATEGORIES, categoryByKey, groupByKey, METHOD_LABELS } from '../lib/categories';
import type { CalculationResult, ExpenseResult } from '../lib/engine';
import { fmtDate, fmtEUR } from '../lib/format';
import { newExpense, uid } from '../lib/sample';
import { LANDLORD, type AllocationMethod, type AppData, type Expense } from '../lib/types';
import type { Update } from './BuildingSection';
import { Badge, Button, Card, Notice, NumInput, Select, TextArea, TextInput, Toggle } from './ui';

const METHOD_OPTIONS = (Object.keys(METHOD_LABELS) as AllocationMethod[]).map((m) => ({ value: m, label: METHOD_LABELS[m] }));

export function StatusIcon({ r }: { r?: ExpenseResult }) {
  if (!r) return null;
  if (!r.entered) return <Circle className="size-5 shrink-0 text-slate-300" aria-label="Noch kein Betrag" />;
  if (!r.ok) return <XCircle className="size-5 shrink-0 text-red-600" aria-label="Fehler" />;
  if (r.warnings.length) return <AlertTriangle className="size-5 shrink-0 text-orange-500" aria-label="Hinweis" />;
  return <CheckCircle2 className="size-5 shrink-0 text-green-600" aria-label="OK" />;
}

export function ExpensesSection({ data, update, calc }: { data: AppData; update: Update; calc: CalculationResult }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const byId = new Map(calc.expenses.map((r) => [r.expense.id, r]));

  const setExp = (id: string, patch: Partial<Expense>) =>
    update((d) => ({ ...d, expenses: d.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  const setValue = (e: Expense, key: string, v: string) => setExp(e.id, { values: { ...e.values, [key]: v } });

  const add = () => {
    const e = newExpense('sonstige', { name: '' });
    update((d) => ({ ...d, expenses: [...d.expenses, e] }));
    setOpenId(e.id);
  };
  const duplicate = (e: Expense) => {
    const copy = { ...e, id: uid(), name: `${e.name} (Kopie)`, reference: '', values: { ...e.values } };
    update((d) => {
      const i = d.expenses.findIndex((x) => x.id === e.id);
      const expenses = [...d.expenses];
      expenses.splice(i + 1, 0, copy);
      return { ...d, expenses };
    });
    setOpenId(copy.id);
  };
  const remove = (e: Expense) => {
    if (confirm(`„${e.name || 'Kostenart'}“ löschen?`)) update((d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== e.id) }));
  };

  const t = calc.totals;
  // Positionen nach Gruppe bündeln (Reihenfolge des ersten Auftretens)
  const blocks: { key: string; group: ReturnType<typeof groupByKey>; items: Expense[] }[] = [];
  for (const e of data.expenses) {
    const g = groupByKey(e.group);
    const found = g && blocks.find((b) => b.group?.key === g.key);
    if (found) found.items.push(e);
    else blocks.push({ key: g ? g.key : e.id, group: g, items: [e] });
  }
  const entered = calc.expenses.filter((r) => r.entered).length;

  const renderExpense = (e: Expense) => {
    const r = byId.get(e.id);
    const open = openId === e.id;
    const cat = categoryByKey(e.category);
    const needsValues = ['consumption', 'heating', 'manual', 'percentage'].includes(e.method);
    const valueSuffix = e.method === 'manual' ? '€' : e.method === 'percentage' ? '%' : e.consumptionUnit;
    return (
      <Card key={e.id} className="p-0">
        <div className="flex items-center gap-2 p-3">
          <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setOpenId(open ? null : e.id)}>
            <StatusIcon r={r} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{e.name || 'Neue Kostenart'}</span>
              <span className="block truncate text-xs text-slate-500">
                {METHOD_LABELS[e.method]}
                {!e.recoverable && ' · nicht umlagefähig'} · {open ? 'schließen' : 'Details'}
              </span>
            </span>
          </button>
          <div className="w-32 shrink-0">
            <NumInput ariaLabel={`Betrag ${e.name}`} value={e.amount} onChange={(v) => setExp(e.id, { amount: v })} suffix="€" placeholder="0,00" />
          </div>
        </div>
        {open && (
          <div className="space-y-4 border-t border-slate-100 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Kategorie"
                value={e.category}
                options={CATEGORIES.map((c) => ({ value: c.key, label: c.label }))}
                onChange={(v) => {
                  const nc = categoryByKey(v);
                  const keepName = e.name.trim() && e.name !== cat?.label;
                  // Verteilungsschlüssel wird bewusst NICHT automatisch geändert.
                  setExp(e.id, { category: v, name: keepName ? e.name : (nc?.label ?? e.name), recoverable: nc?.recoverable ?? true });
                }}
              />
              <TextInput label="Bezeichnung" value={e.name} onChange={(v) => setExp(e.id, { name: v })} />
              <TextInput label="Rechnungsnummer (optional)" value={e.reference} onChange={(v) => setExp(e.id, { reference: v })} />
              <TextInput label="Rechnungsdatum" type="date" value={e.invoiceDate} onChange={(v) => setExp(e.id, { invoiceDate: v })} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <TextInput label="Zeitraum von" type="date" value={e.periodStart} onChange={(v) => setExp(e.id, { periodStart: v })} />
              <TextInput label="Zeitraum bis" type="date" value={e.periodEnd} onChange={(v) => setExp(e.id, { periodEnd: v })} />
              <p className="col-span-2 -mt-1 text-xs text-slate-500">
                Leer lassen = Abrechnungszeitraum ({fmtDate(data.building.periodStart)} – {fmtDate(data.building.periodEnd)}).
              </p>
            </div>

            <Select
              label="Verteilungsschlüssel"
              value={e.method}
              options={METHOD_OPTIONS}
              onChange={(v) => setExp(e.id, { method: v })}
              hint={
                cat && cat.suggested !== e.method ? (
                  <>
                    Üblich für {cat.label}: {METHOD_LABELS[cat.suggested]}.{' '}
                    <button type="button" className="font-medium text-slate-900 underline" onClick={() => setExp(e.id, { method: cat.suggested })}>
                      Übernehmen
                    </button>{' '}
                    – maßgeblich ist der Mietvertrag.
                  </>
                ) : (
                  'Maßgeblich ist der im Mietvertrag vereinbarte Schlüssel.'
                )
              }
            />

            {e.method === 'flat' && (
              <Notice tone="blue">Jede vermietete Wohnung zahlt den eingetragenen Betrag voll – er wird nicht aufgeteilt.</Notice>
            )}

            {e.method === 'units' && (
              <Toggle
                label="Leerstehende Wohnungen mitzählen"
                checked={e.includeVacantUnits}
                onChange={(v) => setExp(e.id, { includeVacantUnits: v })}
                hint="Empfohlen: Der Leerstandsanteil wird dem Vermieter zugerechnet."
              />
            )}

            {e.method === 'heating' && (
              <TextInput
                label="Grundkostenanteil (nach Wohnfläche)"
                value={e.heatingBasePercent}
                onChange={(v) => setExp(e.id, { heatingBasePercent: v })}
                numeric
                suffix="%"
                hint="HeizkostenV: 30–50 % Grundkosten, Rest (50–70 %) nach Verbrauch."
              />
            )}

            {(e.method === 'consumption' || e.method === 'heating') && (
              <TextInput label="Einheit" value={e.consumptionUnit} onChange={(v) => setExp(e.id, { consumptionUnit: v })} placeholder="m³, kWh, Einheiten" />
            )}

            {needsValues && (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                <div className="text-sm font-medium text-slate-700">
                  {e.method === 'manual' ? 'Betrag je Wohnung' : e.method === 'percentage' ? 'Prozent je Wohnung' : 'Verbrauch je Wohnung'}
                </div>
                {data.apartments.map((a) => (
                  <div key={a.id} className="grid grid-cols-[1fr_9rem] items-center gap-2">
                    <span className="truncate text-sm">
                      {a.name}
                      {a.vacant && <span className="text-orange-700"> · Leerstand</span>}
                    </span>
                    <NumInput ariaLabel={a.name} value={e.values[a.id] ?? ''} onChange={(v) => setValue(e, a.id, v)} suffix={valueSuffix} />
                  </div>
                ))}
                <div className="grid grid-cols-[1fr_9rem] items-center gap-2">
                  <span className="text-sm text-slate-600">
                    {e.method === 'consumption' || e.method === 'heating' ? 'Allgemein / Vermieter' : 'Vermieteranteil'}
                  </span>
                  <NumInput ariaLabel="Vermieteranteil" value={e.values[LANDLORD] ?? ''} onChange={(v) => setValue(e, LANDLORD, v)} suffix={valueSuffix} />
                </div>
              </div>
            )}

            <Toggle
              label="Umlagefähig (Betriebskosten nach BetrKV)"
              checked={e.recoverable}
              onChange={(v) => setExp(e.id, { recoverable: v })}
              hint="Aus = Reparatur, Verwaltung o. Ä. – trägt vollständig der Vermieter."
            />
            {cat?.hint && <Notice tone="blue">{cat.hint}</Notice>}

            {r && <Preview r={r} data={data} />}

            <TextArea label="Notizen (optional)" value={e.notes} onChange={(v) => setExp(e.id, { notes: v })} />

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <Button size="sm" variant="ghost" onClick={() => duplicate(e)}>
                <Copy className="size-4" /> Duplizieren
              </Button>
              {!e.fixed && (
                <Button size="sm" variant="danger" className="ml-auto" onClick={() => remove(e)}>
                  <Trash2 className="size-4" /> Löschen
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>
    );
  };


  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-xl bg-white px-3 py-2">
          <div className="text-slate-500">Gesamt</div>
          <div className="font-semibold tabular">{fmtEUR(t.expenses)}</div>
        </div>
        <div className="rounded-xl bg-white px-3 py-2">
          <div className="text-slate-500">Mieter</div>
          <div className="font-semibold tabular">{fmtEUR(t.tenantCosts)}</div>
        </div>
        <div className="rounded-xl bg-white px-3 py-2">
          <div className="text-slate-500">Vermieter</div>
          <div className="font-semibold tabular">{fmtEUR(t.landlordShare)}</div>
        </div>
      </div>

      <p className="px-1 text-sm text-slate-600">
        {entered} von {data.expenses.length} Beträgen eingetragen. Leere Positionen erscheinen nicht auf der Abrechnung.
      </p>

      {blocks.map((b) => (
        <div key={b.key} className="space-y-2">
          {b.group && (
            <div className="flex items-baseline justify-between px-1 pt-2">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">{b.group.label}</h3>
              <span className="text-sm font-semibold tabular">
                {b.group.total}: {fmtEUR(b.items.reduce((s, e) => s.plus(byId.get(e.id)?.amount ?? 0), new Decimal(0)))}
              </span>
            </div>
          )}
          <div className={b.group ? 'space-y-2 border-l-4 border-slate-200 pl-2' : 'space-y-2'}>{b.items.map(renderExpense)}</div>
        </div>
      ))}

      <Button variant="primary" size="lg" className="w-full" onClick={add}>
        <Plus className="size-5" /> Weitere Kostenart hinzufügen
      </Button>
    </div>
  );
}

function Preview({ r, data }: { r: ExpenseResult; data: AppData }) {
  if (!r.entered) return <Notice tone="blue">Betrag eintragen, um die Verteilung zu sehen.</Notice>;
  return (
    <div className="space-y-2">
      {r.errors.map((m, i) => (
        <Notice key={'e' + i} tone="red">
          {m}
        </Notice>
      ))}
      {r.warnings.map((m, i) => (
        <Notice key={'w' + i}>{m}</Notice>
      ))}
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="flex items-center justify-between bg-slate-100 px-3 py-2 text-sm">
          <span className="font-medium">Vorschau der Verteilung</span>
          {r.totalBasis && <span className="text-slate-500">Basis: {r.totalBasis}</span>}
        </div>
        <table className="w-full text-sm">
          <tbody>
            {data.apartments.map((a) => (
              <tr key={a.id} className="border-t border-slate-100">
                <td className="px-3 py-2">
                  <div>{a.name}</div>
                  <div className="text-xs text-slate-500">{r.basis[a.id]}</div>
                </td>
                <td className="px-3 py-2 text-right tabular">{r.ok ? fmtEUR(r.shares[a.id]) : '–'}</td>
              </tr>
            ))}
            <tr className="border-t border-slate-100 bg-orange-50/60">
              <td className="px-3 py-2">
                Vermieter <span className="text-xs text-slate-500">(Leerstand / nicht umlagefähig)</span>
              </td>
              <td className="px-3 py-2 text-right tabular">{r.ok ? fmtEUR(r.landlordShare) : '–'}</td>
            </tr>
            <tr className="border-t border-slate-200 font-semibold">
              <td className="px-3 py-2">Verteilt / Rechnung</td>
              <td className="px-3 py-2 text-right tabular">
                {fmtEUR(r.distributed)} / {fmtEUR(r.amount)}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="px-3 pb-2">
          {r.ok ? <Badge tone="green">Vollständig verteilt</Badge> : <Badge tone="red">Differenz: {fmtEUR(r.difference)}</Badge>}
        </div>
      </div>
    </div>
  );
}
