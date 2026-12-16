import type { Building } from './types';

/** "Musterstraße 10" */
export const streetLine = (b: Building) => `${b.street} ${b.houseNumber}`.trim();

/** "Musterstraße 10, 59065 Hamm" */
export function buildingAddress(b: Building): string {
  return [streetLine(b), `${b.postalCode} ${b.city}`.trim()].filter(Boolean).join(', ');
}

/** Anschrift des Vermieters – bei „gleiche Adresse“ die des Gebäudes. */
export function landlordAddress(b: Building): string {
  return b.landlordSameAddress ? buildingAddress(b) : b.landlordAddress;
}
