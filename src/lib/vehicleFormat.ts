import type { Vehicle } from '@/types';

/** Format model • year for display. Returns empty string if neither set. */
export function formatModelYear(v: Pick<Vehicle, 'model' | 'year'> | null | undefined): string {
  if (!v) return '';
  const parts: string[] = [];
  if (v.model) parts.push(v.model);
  if (v.year) parts.push(String(v.year));
  return parts.join(' • ');
}

export const VEHICLE_YEAR_MIN = 1990;
export function vehicleYearRange(): number[] {
  const max = new Date().getFullYear() + 1;
  const arr: number[] = [];
  for (let y = max; y >= VEHICLE_YEAR_MIN; y--) arr.push(y);
  return arr;
}
