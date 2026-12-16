import { AlertTriangle, Download, Eye, FileArchive, FileJson, FolderOpen, MoreVertical, RotateCcw, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdvancesSection } from './components/AdvancesSection';
import { ApartmentsSection } from './components/ApartmentsSection';
import { BuildingSection } from './components/BuildingSection';
import { ExpensesSection } from './components/ExpensesSection';
import { StatementView } from './components/StatementView';
import { BalanceText, SummarySection } from './components/SummarySection';
import { Badge, Button, Section } from './components/ui';
import { calculateAll } from './lib/engine';
import { fmtDate, fmtEUR, fmtNum, slug } from './lib/format';
import { pdfBlob, zipBlob } from './lib/pdfLazy';
import { downloadBlob, statementFilename } from './lib/statement';
import { emptyData, ensureTemplate, renameDefaultApartments, sampleData } from './lib/sample';
import { clearData, loadData, parseAppData, saveData } from './lib/storage';
import type { AppData } from './lib/types';

export default function App() {
  const [data, setData] = useState<AppData>(() => {
    const saved = loadData();
    return saved ? renameDefaultApartments(ensureTemplate(saved)) : emptyData();
  });
  const [viewId, setViewId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [saved, setSaved] = useState(true);
  const [zipping, setZipping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setSaved(false);
    setData(fn);
  }, []);

  // Auto-Speichern (entprellt)
  useEffect(() => {
    const t = setTimeout(() => {
      saveData(data);
      setSaved(true);
    }, 400);
    return () => clearTimeout(t);
  }, [data]);

  const calc = useMemo(() => calculateAll(data), [data]);
  const occupied = calc.apartments.filter((a) => a.occupied);
  const t = calc.totals;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `Nebenkosten_${data.building.billingYear}_${slug(data.building.name || 'Gebaeude')}.json`);
    setMenu(false);
  };
  const importJson = async (f: File) => {
    try {
      const parsed = parseAppData(JSON.parse(await f.text()));
      if (confirm('Aktuelle Daten durch die importierte Datei ersetzen?')) update(() => renameDefaultApartments(ensureTemplate(parsed)));
    } catch {
      alert('Die Datei konnte nicht gelesen werden. Bitte eine gültige Export-Datei wählen.');
    }
  };
  const reset = () => {
    setMenu(false);
    if (!confirm('Alle Daten löschen und mit einer leeren Abrechnung beginnen? Dies kann nicht rückgängig gemacht werden.')) return;
    clearData();
    update(() => emptyData());
  };
  const loadSample = () => {
    setMenu(false);
    if (confirm('Beispieldaten laden? Ihre aktuellen Daten werden ersetzt.')) update(() => sampleData());
  };
  const downloadZip = async () => {
    setZipping(true);
    try {
      downloadBlob(await zipBlob(calc, data), `Nebenkostenabrechnungen_${data.building.billingYear}.zip`);
    } finally {
      setZipping(false);
    }
  };

  const b = data.building;
  const errorCount = calc.expenses.filter((r) => !r.ok).length;

  return (
    <div className="min-h-dvh bg-white pb-16">
      {/* Kopfzeile */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#0f172a" />
            <path d="M8 15 16 8l8 7v9H8z" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M13 24v-5h6v5" fill="none" stroke="#22c55e" strokeWidth="2.2" />
          </svg>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight">Nebenkosten Rechner</h1>
            <p className="truncate text-xs text-slate-500">
              {b.name || 'Neues Gebäude'} · {fmtDate(b.periodStart)} – {fmtDate(b.periodEnd)} · {saved ? 'gespeichert' : 'speichert …'}
            </p>
          </div>
          <div className="relative">
            <Button variant="ghost" size="sm" aria-label="Menü" onClick={() => setMenu((m) => !m)}>
              <MoreVertical className="size-5" />
            </Button>
            {menu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                <div className="absolute right-0 z-20 mt-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                  <MenuItem icon={<FileJson className="size-4" />} onClick={exportJson}>
                    Daten exportieren (JSON)
                  </MenuItem>
                  <MenuItem
                    icon={<FolderOpen className="size-4" />}
                    onClick={() => {
                      setMenu(false);
                      fileRef.current?.click();
                    }}
                  >
                    Daten importieren (JSON)
                  </MenuItem>
                  <MenuItem icon={<Sparkles className="size-4" />} onClick={loadSample}>
                    Beispieldaten laden
                  </MenuItem>
                  <MenuItem icon={<RotateCcw className="size-4" />} onClick={reset} danger>
                    Zurücksetzen
                  </MenuItem>
                </div>
              </>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importJson(f);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 pt-4">
        {/* Kennzahlen */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Stat label="Wohnungen" value={String(t.apartments)} />
          <Stat label="Wohnfläche" value={`${fmtNum(t.area)} m²`} />
          <Stat label="Bewohner" value={fmtNum(t.residents)} />
          <Stat label="Kosten" value={fmtEUR(t.expenses)} />
          <Stat label="Vorauszahlungen" value={fmtEUR(t.advances)} className="col-span-2 sm:col-span-1" />
        </div>

        {/* Abrechnungen – direkt ansehen */}
        <section className="space-y-2">
          <div className="flex items-end justify-between">
            <h2 className="text-lg font-bold">Abrechnungen</h2>
            {calc.deadline && <span className="text-xs text-slate-500">Zustellung bis {fmtDate(calc.deadline)}</span>}
          </div>
          {occupied.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">
              <p className="font-medium text-slate-900">So geht's:</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                <li>Gebäude & Vermieter eintragen</li>
                <li>Wohnungen mit Fläche, Personen und Vorauszahlung anlegen</li>
                <li>Kostenbeträge aus den Rechnungen eintragen</li>
                <li>Abrechnung ansehen und als PDF herunterladen</li>
              </ol>
            </div>
          )}
          {occupied.map((a) => (
            <div key={a.apartment.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{a.apartment.tenants.filter(Boolean).join(', ') || 'Mieter fehlt'}</div>
                  <div className="truncate text-sm text-slate-500">
                    {a.apartment.name} · {fmtNum(Number(a.apartment.area.replace(',', '.')) || 0)} m² · {a.personsLabel} Pers.
                  </div>
                </div>
                <BalanceText kind={a.kind} balance={a.balance} className="text-right" />
              </div>
              <div className="mt-2 flex justify-between text-sm text-slate-600">
                <span>Kosten {fmtEUR(a.totalCosts)}</span>
                <span>Vorauszahlung {fmtEUR(a.advances.total)}</span>
              </div>
              <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                <Button variant="primary" onClick={() => setViewId(a.apartment.id)}>
                  <Eye className="size-4" /> Abrechnung ansehen
                </Button>
                <Button
                  aria-label="PDF herunterladen"
                  onClick={async () => downloadBlob(await pdfBlob(a, calc, data), statementFilename(a, data))}
                >
                  <Download className="size-4" />
                </Button>
              </div>
            </div>
          ))}
          {calc.apartments
            .filter((a) => !a.occupied)
            .map((a) => (
              <div key={a.apartment.id} className="flex items-center justify-between rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-sm">
                <span>
                  <span className="font-medium">{a.apartment.name}</span> <Badge tone="orange">Leerstand</Badge>
                </span>
                <span className="text-slate-500">keine Abrechnung</span>
              </div>
            ))}
          {t.landlordShare.gt(0) && (
            <div className="flex justify-between rounded-2xl bg-orange-50 px-4 py-3 text-sm text-orange-900">
              <span>Anteil Vermieter (Leerstand / nicht umlagefähig)</span>
              <span className="font-semibold tabular">{fmtEUR(t.landlordShare)}</span>
            </div>
          )}
          {occupied.length > 1 && (
            <Button size="lg" className="w-full" onClick={downloadZip} disabled={zipping}>
              <FileArchive className="size-5" /> {zipping ? 'Wird erstellt …' : 'Alle herunterladen (ZIP)'}
            </Button>
          )}
        </section>

        {/* Hinweise */}
        {calc.warnings.length > 0 && (
          <details className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900" open={errorCount > 0}>
            <summary className="flex cursor-pointer items-center gap-2 font-medium">
              <AlertTriangle className="size-4" /> {calc.warnings.length} Hinweis{calc.warnings.length > 1 ? 'e' : ''} prüfen
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {calc.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </details>
        )}

        <h2 className="pt-2 text-lg font-bold">Daten bearbeiten</h2>
        <Section step={1} defaultOpen={!b.street && !b.landlordName} title="Gebäude & Vermieter" summary={[b.street && `${b.street} ${b.houseNumber}`, b.city].filter(Boolean).join(', ') || 'Angaben fehlen'}>
          <BuildingSection data={data} update={update} />
        </Section>
        <Section step={2} defaultOpen={data.apartments.length === 0} title="Wohnungen & Mieter" summary={`${t.apartments} Wohnungen · ${fmtNum(t.area)} m² · ${fmtNum(t.residents)} Bewohner`}>
          <ApartmentsSection data={data} update={update} />
        </Section>
        <Section
          step={3}
          defaultOpen={data.apartments.length > 0 && !calc.expenses.some((r) => r.entered)}
          title="Kostenarten"
          summary={`${calc.expenses.filter((r) => r.entered).length} von ${data.expenses.length} eingetragen · ${fmtEUR(t.expenses)}`}
          badge={errorCount > 0 ? <Badge tone="red">{errorCount} Fehler</Badge> : undefined}
        >
          <ExpensesSection data={data} update={update} calc={calc} />
        </Section>
        <Section step={4} title="Vorauszahlungen" summary={`Gesamt ${fmtEUR(t.advances)}`}>
          <AdvancesSection data={data} update={update} />
        </Section>
        <Section step={5} title="Berechnungsübersicht" summary="Gebäudekosten und Ergebnis je Wohnung">
          <SummarySection calc={calc} />
        </Section>

        <p className="px-2 pt-4 text-center text-xs text-slate-400">
          Berechnungs- und Dokumentenwerkzeug – keine Rechtsberatung. Umlageschlüssel gemäß Mietvertrag, § 556 BGB, BetrKV und HeizkostenV prüfen.
          Alle Daten bleiben lokal in Ihrem Browser.
        </p>
      </main>

      {viewId && <StatementView calc={calc} data={data} aptId={viewId} onNavigate={setViewId} onClose={() => setViewId(null)} />}
    </div>
  );
}

function Stat({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  return (
    <div className={`rounded-2xl bg-slate-50 px-3 py-2.5 ${className}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="truncate text-base font-bold tabular">{value}</div>
    </div>
  );
}

function MenuItem({ icon, children, onClick, danger }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50 ${danger ? 'text-red-700' : ''}`}>
      {icon}
      {children}
    </button>
  );
}
