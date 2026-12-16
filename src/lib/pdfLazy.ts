/** Lädt jsPDF/JSZip erst bei Bedarf – schnellerer Start auf dem Handy. */
import type { ApartmentResult, CalculationResult } from './engine';
import type { AppData } from './types';

const load = () => import('./pdf');

export function preloadPdf() {
  void load();
}

export async function pdfBlob(apt: ApartmentResult, calc: CalculationResult, data: AppData): Promise<Blob> {
  const m = await load();
  return m.buildStatementPdf(apt, calc, data).output('blob');
}

export async function zipBlob(calc: CalculationResult, data: AppData): Promise<Blob> {
  return (await load()).buildZip(calc, data);
}
