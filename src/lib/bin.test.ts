import { describe, it, expect } from 'vitest';
import {
  vehicleBinCategory,
  caseToBinItem,
  vehicleToBinItem,
  companyToBinItem,
  shopToBinItem,
  attachmentToBinItem,
  BIN_CATEGORY_ORDER,
} from './bin';

describe('vehicleBinCategory', () => {
  it('puts trailers in the Trailers tab', () => {
    expect(vehicleBinCategory('Trailer')).toBe('trailers');
    expect(vehicleBinCategory('reefer trailer')).toBe('trailers');
  });
  it('puts trucks and unknown types in the Trucks tab', () => {
    expect(vehicleBinCategory('Truck')).toBe('trucks');
    expect(vehicleBinCategory('')).toBe('trucks');
    expect(vehicleBinCategory(null)).toBe('trucks');
  });
});

describe('bin item mapping', () => {
  const meta = { deleted_at: '2026-11-01T10:00:00Z', deleted_by: { displayName: 'Fayzullo' } };

  it('maps a case with its number and driver', () => {
    const item = caseToBinItem({ id: '1', case_number: 'C-100', driver_name: 'John', ...meta });
    expect(item.category).toBe('cases');
    expect(item.table).toBe('cases');
    expect(item.title).toBe('Case C-100');
    expect(item.subtitle).toBe('Driver: John');
    expect(item.deletedBy).toBe('Fayzullo');
  });

  it('maps a vehicle with model and year', () => {
    const item = vehicleToBinItem({ id: '2', unit_number: 'T-44', type: 'Truck', model: 'Volvo VNL', year: 2022, ...meta });
    expect(item.category).toBe('trucks');
    expect(item.title).toBe('Unit T-44');
    expect(item.subtitle).toBe('Volvo VNL • 2022');
  });

  it('maps a company with its state', () => {
    const item = companyToBinItem({ id: '3', name: 'ABC Logistics', state: 'TX', ...meta });
    expect(item.category).toBe('companies');
    expect(item.subtitle).toBe('TX');
  });

  it('maps a shop with city and state', () => {
    const item = shopToBinItem({ id: '4', name: 'Mike\'s Repair', city: 'Dallas', state: 'TX', ...meta });
    expect(item.category).toBe('shops');
    expect(item.subtitle).toBe('Dallas, TX');
  });

  it('maps an attachment with a friendly kind label', () => {
    const item = attachmentToBinItem({ id: '5', name: 'photo.jpg', entity_type: 'case', file_type: 'image', ...meta });
    expect(item.category).toBe('files');
    expect(item.table).toBe('attachments');
    expect(item.subtitle).toBe('Photo from case');
  });

  it('handles a missing deleted_by snapshot', () => {
    const item = caseToBinItem({ id: '6', case_number: 'C-1', deleted_at: meta.deleted_at, deleted_by: null });
    expect(item.deletedBy).toBeUndefined();
  });
});

describe('BIN_CATEGORY_ORDER', () => {
  it('covers every category exactly once', () => {
    expect(BIN_CATEGORY_ORDER).toEqual(['cases', 'trucks', 'trailers', 'companies', 'shops', 'files']);
  });
});
