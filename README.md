# Nebenkosten Rechner

Mobile-first web app for German landlords: calculate the annual operating-cost statement (Nebenkostenabrechnung) for a building and create one PDF statement per apartment. Everything runs in the browser. There is no server and no login, and data stays in LocalStorage.

## Installation

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # development server, also reachable on your local network (open it on your phone)
npm test           # unit tests for the calculation engine
npm run build      # production build in dist/
npm run preview    # serve the built app locally
```

**Without a server (double-click):** run `npm run build:file`. It creates `Nebenkosten-Rechner.html` in the project folder: a single self-contained file you can open by double-clicking in Chrome, copy to a USB stick, or send to your phone. Do not open the root `index.html` directly; it is only the Vite source entry and shows a blank page.

To use it on your phone, start `npm run dev` and open the "Network" URL that Vite prints (e.g. `http://192.168.x.x:5173`) on a phone in the same Wi-Fi network. To host it, upload the `dist/` folder to any static web host.

## Usage

1. **Abrechnungen** (top of the page): each tenant has a card showing costs, advance payments and the result (Nachzahlung in orange, Guthaben in green).
2. **Abrechnung ansehen** opens the statement as a full-screen preview. If it looks right:
   - **PDF herunterladen**: A4 PDF
   - **Teilen** (on phones): send the PDF via WhatsApp, e-mail, etc.
   - **Drucken**: opens the PDF for printing
   - Use the arrows to flip through all statements.
3. **Alle herunterladen (ZIP)** downloads every statement in one archive.
4. **Daten bearbeiten**, in collapsible steps:
   1. Gebäude & Vermieter: address, landlord, IBAN, billing period, person-key settings
   2. Wohnungen & Mieter: area, tenants, adults/children, move-in/out, changes in the number of residents, vacancy (Leerstand)
   3. Kostenarten: amount, period, Verteilungsschlüssel, a live preview of each apartment's share, and a reconciliation check
   4. Vorauszahlungen: monthly amount, plus a per-month override for missed or different payments
   5. Berechnungsübersicht: building totals, tenant vs. landlord split, and a reconciliation badge
5. The menu (⋮) has JSON export, JSON import, sample data and reset.

The app starts empty. Input works in this order:
1. **Wohnungen & Mieter**: total living area of the building (e.g. 320 m²) and the number of apartments; then for each apartment: name, number of members, living area. Area not assigned to any apartment (e.g. a vacant flat) is charged to the landlord.
2. **Kostenarten**: always the same fixed positions, with an amount field directly on each row:
   - *Betriebskosten*: Grundsteuer, Wohngebäudeversicherung, Haftpflichtversicherung, Schornsteinfeger, Straßenreinigung, Betriebskosten (subtotal "Total Betriebskosten")
   - *Müllabfuhrgebühr*: 1 × 80 L Behälter, 1 × 120 L Behälter (subtotal)
   - Entwässerung
   - Stromabrechnung
   - *Wasserabrechnung*: Trinkwasser, Abwassergebühr (subtotal)
   - Thermenwartung

   Positions left empty do not appear on the statement. More positions can be added.

Sample data can be loaded from the menu (⋮).

## Allocation methods (Verteilungsschlüssel)

| Method | Calculation | Vacancy |
|---|---|---|
| Nach Wohnfläche | area × occupied days ÷ (total area × period days) | vacant area-days → landlord |
| Nach Personen | person-days ÷ total person-days (children weighted, default 1) | vacant days × fictional persons (default 1) → landlord |
| Nach Wohneinheiten | occupied unit-days ÷ unit-days | configurable whether vacant units count; if they do, their share → landlord |
| Nach Verbrauch | meter value ÷ total consumption | consumption of vacant units, plus the "Allgemein" value → landlord |
| Heizkosten (HeizkostenV) | base share (30–50 %) by area + remainder by consumption | as above |
| Manuelle Verteilung | entered amounts; must add up to the invoice amount | landlord field |
| Individuelle Verteilung | entered percentages; must add up to 100 % | landlord field |

The allocation method is never changed automatically. When the category changes, the app only shows a suggestion with an "Übernehmen" (apply) link.

### Accuracy
- All calculations use `decimal.js`, with no floating-point arithmetic.
- Amounts are rounded to cents only at the very end. Leftover cents go to the largest remainders (largest-remainder method). Ties go to whichever comes first in the order apartments → landlord, so results are deterministic.
- For every expense: sum of tenant shares + landlord share = invoice amount. Any deviation is shown as an error.
- Expenses marked non-recoverable (repairs, administration) are borne entirely by the landlord and do not appear on the tenant statement.
- Warnings appear for: possible duplicate entries, heating costs allocated without consumption, missing data, different billing periods, and the § 556 (3) BGB delivery deadline.

## Project structure

```
src/lib/engine.ts       calculation engine (UI-independent)
src/lib/engine.test.ts  unit tests (vitest)
src/lib/statement.ts    statement data model (HTML preview + PDF)
src/lib/pdf.ts          PDF (jsPDF + autotable) and ZIP (JSZip), lazy-loaded
src/lib/storage.ts      LocalStorage + import validation (zod)
src/lib/sample.ts       sample data
src/components/         UI sections
```

Tech: React 19, TypeScript, Vite, Tailwind CSS 4, decimal.js, jsPDF, JSZip, zod, lucide icons.

## Note

This is a calculation and document tool, not legal advice. Allocation keys must match the rental agreement, § 556 BGB, the BetrKV and the HeizkostenV.

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` runs the tests, builds the app and publishes it on every push to `main`.

One-time setup: on GitHub open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.

The app is then available at `https://<user>.github.io/<repo>/`. Relative paths (`base: './'`) make it work under any repository name.
