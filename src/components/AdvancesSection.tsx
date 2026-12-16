import { calculateAdvancePayments } from '../lib/engine';
import { fmtEUR, fmtMonth } from '../lib/format';
import type { AppData, Apartment } from '../lib/types';
import type { Update } from './BuildingSection';
import { Card, TextInput } from './ui';

export function AdvancesSection({ data, update }: { data: AppData; update: Update }) {
  const setApt = (id: string, patch: Partial<Apartment>) =>
    update((d) => ({ ...d, apartments: d.apartments.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));

  const occupied = data.apartments.filter((a) => !a.vacant);
  if (occupied.length === 0) return <p className="text-sm text-slate-500">Keine vermieteten Wohnungen.</p>;

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Es zählen nur Monate innerhalb der Mietzeit. Weicht eine Zahlung ab (oder fehlt), tragen Sie den tatsächlichen Betrag im Monat ein – „0“ =
        nicht gezahlt.
      </p>
      {occupied.map((a) => {
        const adv = calculateAdvancePayments(a, data.building);
        return (
          <Card key={a.id} className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-semibold">{a.name}</div>
                <div className="truncate text-sm text-slate-500">{a.tenants.filter(Boolean).join(', ') || 'Mieter fehlt'}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold tabular">{fmtEUR(adv.total)}</div>
                <div className="text-xs text-slate-500">{adv.paidMonths} Monate</div>
              </div>
            </div>
            <TextInput label="Monatliche Vorauszahlung" value={a.advanceMonthly} onChange={(v) => setApt(a.id, { advanceMonthly: v })} numeric suffix="€" />
            {adv.months.length > 0 && (
              <details className="group">
                <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">Einzelne Monate anpassen</summary>
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {adv.months.map((m) => (
                    <label key={m.key} className="flex flex-col gap-1">
                      <span className="text-xs text-slate-500">{fmtMonth(m.key)}</span>
                      <input
                        inputMode="decimal"
                        value={a.advanceOverrides[m.key] ?? ''}
                        placeholder={a.advanceMonthly || '0'}
                        onChange={(e) => {
                          const o = { ...a.advanceOverrides };
                          if (e.target.value === '') delete o[m.key];
                          else o[m.key] = e.target.value;
                          setApt(a.id, { advanceOverrides: o });
                        }}
                        className={`h-10 w-full rounded-lg border px-2 text-right tabular focus:outline-none focus:ring-2 focus:ring-slate-900/20 ${
                          m.overridden ? 'border-orange-400 bg-orange-50' : 'border-slate-300'
                        }`}
                      />
                    </label>
                  ))}
                </div>
              </details>
            )}
          </Card>
        );
      })}
    </div>
  );
}
