/**
 * Bin (soft-delete) helpers — pure functions, unit-tested.
 * Deleted rows keep their data and live in the Bin until restored
 * or permanently purged.
 */

export type BinTable = 'cases' | 'vehicles' | 'companies' | 'shops' | 'attachments';

export type BinCategory = 'cases' | 'trucks' | 'trailers' | 'companies' | 'shops' | 'files';

export interface BinItem {
  id: string;
  table: BinTable;
  category: BinCategory;
  title: string;
  subtitle?: string;
  deletedAt: string;
  deletedBy?: string;
}

/** Vehicles are split into Trucks / Trailers tabs by their type field. */
export function vehicleBinCategory(type: string | null | undefined): 'trucks' | 'trailers' {
  return (type || '').toLowerCase().includes('trailer') ? 'trailers' : 'trucks';
}

interface DeletedBy {
  displayName?: string;
}

function deletedByName(value: unknown): string | undefined {
  if (value && typeof value === 'object' && 'displayName' in (value as DeletedBy)) {
    const name = (value as DeletedBy).displayName;
    if (typeof name === 'string' && name.trim()) return name;
  }
  return undefined;
}

const base = (row: { id: string; deleted_at: string; deleted_by?: unknown }) => ({
  deletedAt: row.deleted_at,
  deletedBy: deletedByName(row.deleted_by),
});

export function caseToBinItem(row: {
  id: string; case_number: string; driver_name?: string | null;
  deleted_at: string; deleted_by?: unknown;
}): BinItem {
  return {
    id: row.id, table: 'cases', category: 'cases',
    title: `Case ${row.case_number}`,
    subtitle: row.driver_name ? `Driver: ${row.driver_name}` : undefined,
    ...base(row),
  };
}

export function vehicleToBinItem(row: {
  id: string; unit_number: string; type?: string | null;
  model?: string | null; year?: number | null;
  deleted_at: string; deleted_by?: unknown;
}): BinItem {
  const modelYear = [row.model, row.year].filter(Boolean).join(' • ');
  return {
    id: row.id, table: 'vehicles', category: vehicleBinCategory(row.type),
    title: `Unit ${row.unit_number}`,
    subtitle: modelYear || undefined,
    ...base(row),
  };
}

export function companyToBinItem(row: {
  id: string; name: string; state?: string | null;
  deleted_at: string; deleted_by?: unknown;
}): BinItem {
  return {
    id: row.id, table: 'companies', category: 'companies',
    title: row.name,
    subtitle: row.state || undefined,
    ...base(row),
  };
}

export function shopToBinItem(row: {
  id: string; name: string; city?: string | null; state?: string | null;
  deleted_at: string; deleted_by?: unknown;
}): BinItem {
  const where = [row.city, row.state].filter(Boolean).join(', ');
  return {
    id: row.id, table: 'shops', category: 'shops',
    title: row.name,
    subtitle: where || undefined,
    ...base(row),
  };
}

export function attachmentToBinItem(row: {
  id: string; name: string; entity_type?: string | null; file_type?: string | null;
  deleted_at: string; deleted_by?: unknown;
}): BinItem {
  const kind = row.file_type === 'image' ? 'Photo' : row.file_type === 'video' ? 'Video' : 'File';
  const from = row.entity_type ? ` from ${row.entity_type}` : '';
  return {
    id: row.id, table: 'attachments', category: 'files',
    title: row.name,
    subtitle: `${kind}${from}`,
    ...base(row),
  };
}

export const BIN_CATEGORY_LABELS: Record<BinCategory, string> = {
  cases: 'Cases',
  trucks: 'Trucks',
  trailers: 'Trailers',
  companies: 'Companies',
  shops: 'Shops',
  files: 'Media & Files',
};

export const BIN_CATEGORY_ORDER: BinCategory[] = [
  'cases', 'trucks', 'trailers', 'companies', 'shops', 'files',
];
