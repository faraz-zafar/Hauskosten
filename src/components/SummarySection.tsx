import Decimal from 'decimal.js';
import type { CalculationResult } from '../lib/engine';
import { fmtEUR } from '../lib/format';
import { mainRows } from '../lib/statement';
import { Badge } from './ui';
import { StatusIcon } from './ExpensesSection';

export function BalanceText({ kind, balance, className = '' }: { kind: string; balance: Decimal; className?: string }) {
  const color = kind === 'nachzahlung' ? 'text-orange-700' : kind === 'guthaben' ? 'text-green-700' : 'text-slate-700';
  const label = kind === 'nachzahlung' ? 'Nachzahlung' : kind === 'guthaben' ? 'Guthaben' : 'Ausgeglichen';
  return (
    <span className={`${color} ${className}`}>
      <span className="block text-xs font-medium uppercase tracking-wide">{label}</span>
      <span className="block font-semibold tabular">{fmtEUR(balance.abs())}</span>
    </span>
  );
}

export function SummarySection({ calc }: { calc: CalculationResult }) {
  const ok = calc.expenses.filter((r) => r.ok);
  const sumTenants = calc.apartments.reduce((s, a) => s.plus(a.totalCosts), new Decimal(0));
  const reconciled = sumTenants.plus(calc.totals.landlordShare).equals(ok.reduce((s, r) => s.plus(r.amount), new Decimal(0)));

  return (
    <div className="space-y-5">
      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Gebäudekosten</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[22rem] text-sm">
            <thead className="bg-slate-100 text-left text-slate-600">
              <tr>
                <th className="px-3 py-2 font-medium">Kostenart</th>
                <th className="px-3 py-2 text-right font-medium">Gesamt</th>
                <th className="px-3 py-2 text-right font-medium">Mieter</th>
                <th className="px-3 py-2 text-right font-medium">Vermieter</th>
              </tr>
            </thead>
            <tbody>
              {calc.expenses.map((r) => (
                <tr key={r.expense.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <StatusIcon r={r} />
                      <span>
                        {r.expense.name}
                        <span className="block text-xs text-slate-500">{r.methodLabel}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular">{fmtEUR(r.amount)}</td>
                  <td className="px-3 py-2 text-right tabular">{r.ok ? fmtEUR(r.tenantTotal) : '–'}</td>
                  <td className="px-3 py-2 text-right tabular">{r.ok ? fmtEUR(r.landlordShare) : '–'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-semibold">
              <tr>
                <td className="px-3 py-2">Summe</td>
                <td className="px-3 py-2 text-right tabular">{fmtEUR(calc.totals.expenses)}</td>
                <td className="px-3 py-2 text-right tabular">{fmtEUR(calc.totals.tenantCosts)}</td>
                <td className="px-3 py-2 text-right tabular">{fmtEUR(calc.totals.landlordShare)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="mt-2">
          {reconciled ? (
            <Badge tone="green">✓ Abgestimmt: Mieteranteile + Vermieteranteil = Gesamtkosten</Badge>
          ) : (
            <Badge tone="red">Nicht abgestimmt – bitte Fehler prüfen</Badge>
          )}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Je Wohnung</h3>
        <div className="space-y-2">
          {calc.apartments.map((a) => (
            <details key={a.apartment.id} className="rounded-xl border border-slate-200 bg-white">
              <summary className="flex cursor-pointer items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{a.apartment.name}</span>
                  <span className="block truncate text-sm text-slate-500">
                    {a.occupied ? a.apartment.tenants.filter(Boolean).join(', ') : 'Leerstand – keine Abrechnung'}
                  </span>
                </span>
                {a.occupied && <BalanceText kind={a.kind} balance={a.balance} className="text-right" />}
              </summary>
              {a.occupied && (
                <table className="w-full border-t border-slate-100 text-sm">
                  <tbody>
                    {mainRows(a).map((r) => (
                      <tr key={r.key} className="border-b border-slate-50">
                        <td className="px-4 py-1.5">{r.short}</td>
                        <td className="px-4 py-1.5 text-right tabular">{fmtEUR(r.share)}</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td className="px-4 py-2">Kosten gesamt</td>
                      <td className="px-4 py-2 text-right tabular">{fmtEUR(a.totalCosts)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-1.5">Vorauszahlungen ({a.advances.paidMonths} Monate)</td>
                      <td className="px-4 py-1.5 text-right tabular">– {fmtEUR(a.advances.total)}</td>
                    </tr>
                    <tr className="border-t border-slate-200 font-semibold">
                      <td className="px-4 py-2">Ergebnis</td>
                      <td className="px-4 py-2 text-right">
                        <BalanceText kind={a.kind} balance={a.balance} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
