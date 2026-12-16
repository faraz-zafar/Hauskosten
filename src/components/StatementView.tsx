import { ChevronLeft, ChevronRight, Download, Printer, Share2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApartmentResult, CalculationResult } from '../lib/engine';
import { pdfBlob, preloadPdf } from '../lib/pdfLazy';
import { downloadBlob, statementFilename, statementModel } from '../lib/statement';
import type { AppData } from '../lib/types';
import { Button } from './ui';

/**
 * Vollbild-Vorschau der Abrechnung (HTML, für Handy optimiert).
 * Erst ansehen – dann bei Gefallen als PDF herunterladen, teilen oder drucken.
 */
export function StatementView({
  calc,
  data,
  aptId,
  onNavigate,
  onClose,
}: {
  calc: CalculationResult;
  data: AppData;
  aptId: string;
  onNavigate: (id: string) => void;
  onClose: () => void;
}) {
  const list = calc.apartments.filter((a) => a.occupied);
  const idx = list.findIndex((a) => a.apartment.id === aptId);
  const apt = list[idx];
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    preloadPdf();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  if (!apt) return null;

  const name = statementFilename(apt, data);

  const download = async () => {
    setBusy(true);
    try {
      downloadBlob(await pdfBlob(apt, calc, data), name);
    } finally {
      setBusy(false);
    }
  };
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] });

  const share = async () => {
    setBusy(true);
    try {
      const f = new File([await pdfBlob(apt, calc, data)], name, { type: 'application/pdf' });
      await navigator.share({ files: [f], title: name });
    } catch {
      /* abgebrochen */
    } finally {
      setBusy(false);
    }
  };

  const print = async () => {
    // Fenster sofort öffnen (Popup-Blocker auf dem Handy), dann PDF laden
    const win = window.open('', '_blank');
    const url = URL.createObjectURL(await pdfBlob(apt, calc, data));
    if (win) win.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-200" role="dialog" aria-modal="true" aria-label="Abrechnung ansehen">
      {/* Kopfzeile */}
      <div className="flex items-center gap-1 border-b border-slate-300 bg-white px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Schließen">
          <X className="size-5" />
        </Button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-sm font-semibold">{apt.apartment.name}</div>
          <div className="text-xs text-slate-500">
            Abrechnung {idx + 1} von {list.length}
          </div>
        </div>
        <Button variant="ghost" size="sm" disabled={idx <= 0} onClick={() => onNavigate(list[idx - 1].apartment.id)} aria-label="Vorherige">
          <ChevronLeft className="size-5" />
        </Button>
        <Button variant="ghost" size="sm" disabled={idx >= list.length - 1} onClick={() => onNavigate(list[idx + 1].apartment.id)} aria-label="Nächste">
          <ChevronRight className="size-5" />
        </Button>
      </div>

      {/* Dokument */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-6">
        <StatementDocument apt={apt} calc={calc} data={data} />
      </div>

      {/* Aktionen */}
      <div className="grid grid-cols-[1fr_auto_auto] gap-2 border-t border-slate-300 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button variant="primary" size="lg" onClick={download} disabled={busy}>
          <Download className="size-5" /> PDF herunterladen
        </Button>
        {canShare && (
          <Button size="lg" onClick={share} disabled={busy} aria-label="Teilen">
            <Share2 className="size-5" />
          </Button>
        )}
        <Button size="lg" onClick={print} aria-label="Öffnen / Drucken" className={canShare ? '' : 'col-span-2'}>
          <Printer className="size-5" />
        </Button>
      </div>
    </div>
  );
}

export function StatementDocument({ apt, calc, data }: { apt: ApartmentResult; calc: CalculationResult; data: AppData }) {
  const m = statementModel(apt, calc, data);
  const resultColor = m.kind === 'nachzahlung' ? 'text-orange-700' : m.kind === 'guthaben' ? 'text-green-700' : 'text-slate-900';
  return (
    <article className="mx-auto max-w-[210mm] rounded-lg bg-white p-5 text-[13px] leading-snug text-slate-900 shadow-sm sm:p-10 sm:text-sm">
      <header className="flex flex-col-reverse gap-4 sm:flex-row sm:justify-between">
        <div>
          <div className="mb-1 border-b border-slate-300 pb-0.5 text-[10px] text-slate-500">
            {[m.landlord.name, m.landlord.address].filter(Boolean).join(' · ')}
          </div>
          {m.tenantNames.map((t) => (
            <div key={t}>{t}</div>
          ))}
          <div>{m.objectAddress}</div>
          <div>{m.objectCity}</div>
        </div>
        <div className="text-slate-500 sm:text-right">
          <div className="font-semibold text-slate-900">{m.landlord.name}</div>
          <div>{m.landlord.address}</div>
          <div>{m.landlord.contact}</div>
          <div className="mt-2">
            {m.city ? `${m.city}, ` : ''}
            {m.date}
          </div>
        </div>
      </header>

      <h1 className="mt-6 text-xl font-bold tracking-tight sm:text-2xl">{m.title}</h1>
      <div className="text-slate-600">Abrechnungsjahr: {m.year}</div>

      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border border-slate-200 p-3">
        {m.info.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-500">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-6 mb-2 font-semibold">Aufstellung der Betriebskosten</h2>
      {/* Handy: Kartenliste; ab sm: Tabelle */}
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 sm:hidden">
        {m.rows.map((l, i) => (
          <div key={i} className="p-3">
            <div className="flex justify-between gap-3">
              <span className="font-medium">{l.name}</span>
              <span className="font-semibold tabular">{l.share}</span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {l.total} · {l.method}
              {l.basis !== '–' && ` · ${l.basis} von ${l.totalBasis}`}
            </div>
          </div>
        ))}
        <div className="flex justify-between bg-slate-100 p-3 font-semibold">
          <span>Summe Ihrer Betriebskosten</span>
          <span className="tabular">{m.totalCosts}</span>
        </div>
      </div>
      <table className="hidden w-full text-left text-[13px] sm:table">
        <thead className="bg-slate-900 text-white">
          <tr>
            <th className="px-2 py-1.5 font-semibold">Kostenart</th>
            <th className="px-2 py-1.5 text-right font-semibold">Gesamtkosten</th>
            <th className="px-2 py-1.5 font-semibold">Schlüssel</th>
            <th className="px-2 py-1.5 font-semibold">Basis gesamt</th>
            <th className="px-2 py-1.5 font-semibold">Ihre Basis</th>
            <th className="px-2 py-1.5 text-right font-semibold">Ihr Anteil</th>
          </tr>
        </thead>
        <tbody>
          {m.rows.map((l, i) => (
            <tr key={i} className="odd:bg-white even:bg-slate-50">
              <td className="px-2 py-1.5">{l.name}</td>
              <td className="px-2 py-1.5 text-right tabular">{l.total}</td>
              <td className="px-2 py-1.5">{l.method}</td>
              <td className="px-2 py-1.5">{l.totalBasis}</td>
              <td className="px-2 py-1.5">{l.basis}</td>
              <td className="px-2 py-1.5 text-right font-semibold tabular">{l.share}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-100 font-semibold">
          <tr>
            <td className="px-2 py-1.5" colSpan={5}>
              Summe Ihrer Betriebskosten
            </td>
            <td className="px-2 py-1.5 text-right tabular">{m.totalCosts}</td>
          </tr>
        </tfoot>
      </table>

      <h2 className="mt-6 mb-2 font-semibold">Ergebnis</h2>
      <div className="rounded-lg border border-slate-200">
        <div className="flex justify-between px-3 py-2">
          <span>Ihre Betriebskosten gesamt</span>
          <span className="whitespace-nowrap tabular">{m.totalCosts}</span>
        </div>
        <div className="flex justify-between border-t border-slate-100 px-3 py-2">
          <span>Geleistete Vorauszahlungen ({m.advanceMonths} Monate)</span>
          <span className="whitespace-nowrap tabular">– {m.advances}</span>
        </div>
        <div className={`flex justify-between bg-slate-100 px-3 py-2.5 text-lg font-bold ${resultColor}`}>
          <span>{m.resultLabel}</span>
          <span className="tabular">{m.balance}</span>
        </div>
        {m.paymentDeadline && m.kind !== 'ausgeglichen' && (
          <div className="flex justify-between border-t border-slate-100 px-3 py-2">
            <span>{m.kind === 'nachzahlung' ? 'Zahlbar bis' : 'Erstattung bis'}</span>
            <span className="font-semibold tabular">{m.paymentDeadline}</span>
          </div>
        )}
      </div>

      <p className="mt-4">{m.paymentText}</p>
      {m.notes.trim() && <p className="mt-2">Bemerkungen: {m.notes}</p>}

      <h2 className="mt-6 mb-2 font-semibold">So wurde Ihr Anteil berechnet</h2>
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {m.details.map((b, bi) => (
          <div key={bi} className="p-3">
            <div className="font-medium">{b.title}</div>
            <div className="mt-1 space-y-1.5">
              {b.lines.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto] gap-x-3 text-[13px]">
                  <span>
                    {(b.lines.length > 1 || l.name !== b.title) && <span className="text-slate-700">{l.name}: </span>}
                    <span className="text-slate-500">{l.formula}</span>
                  </span>
                  <span className="whitespace-nowrap text-right tabular">= {l.share}</span>
                </div>
              ))}
              {b.subtotal && (
                <div className="flex justify-between border-t border-dashed border-slate-200 pt-1.5 font-semibold">
                  <span>Summe {b.title.replace(/^Total /, '')}</span>
                  <span className="tabular">{b.subtotal}</span>
                </div>
              )}
            </div>
          </div>
        ))}
        <div className="flex justify-between gap-3 p-3 font-semibold">
          <span>Ihre Betriebskosten gesamt</span>
          <span className="tabular">{m.totalCosts}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-x-3 p-3">
          <span>
            Vorauszahlungen<span className="block text-[13px] text-slate-500">{m.advanceFormula}</span>
          </span>
          <span className="whitespace-nowrap tabular">{m.advances}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-x-3 bg-slate-50 p-3 font-semibold">
          <span>
            {m.resultLabel}
            <span className="block text-[13px] font-normal text-slate-500">Kosten − Vorauszahlungen: {m.resultFormula}</span>
          </span>
          <span className="whitespace-nowrap tabular">{m.balance}</span>
        </div>
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-500">
        {m.legend.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
        <li>Beträge werden centgenau gerundet; Rundungsdifferenzen von ±0,01 € werden so ausgeglichen, dass die Summe aller Anteile genau den Gesamtkosten entspricht.</li>
      </ul>
      <p className="mt-3 text-xs text-slate-500">
        Die Abrechnung erfolgt nach den im Mietvertrag vereinbarten Umlageschlüsseln (§ 556 BGB, BetrKV, HeizkostenV). Die zugrunde liegenden Belege
        können nach Absprache eingesehen werden. Einwendungen sind spätestens bis zum Ablauf des zwölften Monats nach Zugang dieser Abrechnung
        mitzuteilen (§ 556 Abs. 3 BGB).
      </p>

      <div className="mt-10 flex justify-between gap-6 text-xs text-slate-500">
        <div className="flex-1 border-t border-slate-800 pt-1">Unterschrift Vermieter</div>
        <div className="w-32 border-t border-slate-800 pt-1 text-right">Erstellt am {m.date}</div>
      </div>
    </article>
  );
}
