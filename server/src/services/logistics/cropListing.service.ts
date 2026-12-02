export type QuantityUnit = 'kg' | 'quintal' | 'tonne';

export type ListingStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'RESERVED'
  | 'PARTIALLY_ALLOCATED'
  | 'ALLOCATED'
  | 'SOLD'
  | 'CANCELLED';

const UNIT_TO_KG: Record<QuantityUnit, number> = {
  kg: 1,
  quintal: 100,
  tonne: 1000,
};

const VALID_TRANSITIONS: Record<ListingStatus, ListingStatus[]> = {
  DRAFT: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['RESERVED', 'PARTIALLY_ALLOCATED', 'ALLOCATED', 'CANCELLED'],
  RESERVED: ['ACTIVE', 'PARTIALLY_ALLOCATED', 'ALLOCATED', 'CANCELLED'],
  PARTIALLY_ALLOCATED: ['ALLOCATED', 'SOLD', 'CANCELLED'],
  ALLOCATED: ['SOLD', 'CANCELLED'],
  SOLD: [],
  CANCELLED: [],
};

export class CropListingService {
  static toCanonicalKg(quantity: number, unit: QuantityUnit): number {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error('Quantity must be a positive finite number.');
    }
    const factor = UNIT_TO_KG[unit];
    if (!factor) {
      throw new Error(`Unsupported quantity unit: ${unit}`);
    }
    return Number((quantity * factor).toFixed(2));
  }

  static canTransition(from: ListingStatus, to: ListingStatus): boolean {
    if (from === to) return true;
    return VALID_TRANSITIONS[from]?.includes(to) ?? false;
  }

  static assertCanAllocate(remainingKg: number, requestedKg: number): void {
    if (!Number.isFinite(requestedKg) || requestedKg <= 0) {
      throw new Error('Requested allocation quantity must be positive.');
    }
    if (requestedKg > remainingKg) {
      throw new Error(
        `Over-allocation rejected: requested ${requestedKg} kg exceeds available ${remainingKg} kg.`
      );
    }
  }
}
