export interface TransportProviderRecord {
  providerId: string;
  businessName: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
}

export interface TransportVehicleRecord {
  vehicleId: string;
  providerId: string;
  vehicleType: string;
  registrationNumber: string;
  capacityKg: number;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
  activeStatus: boolean;
}

export interface TransportQuotationRecord {
  quotationId: string;
  poolId: string;
  providerId: string;
  vehicleId: string;
  quotedTotalCostInr: number;
  loadingUnloadingCostInr: number;
  estimatedDistanceKm?: number | null;
  estimatedDurationMin?: number | null;
  validUntil: string;
  status: 'SUBMITTED' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED';
}

export class TransporterService {
  static isProviderAndVehicleVerified(
    provider: TransportProviderRecord,
    vehicle: TransportVehicleRecord
  ): { eligible: boolean; reason?: string } {
    if (provider.verificationStatus !== 'VERIFIED') {
      return {
        eligible: false,
        reason: `Transporter ${provider.businessName} is ${provider.verificationStatus}, not VERIFIED.`
      };
    }
    if (vehicle.verificationStatus !== 'VERIFIED') {
      return {
        eligible: false,
        reason: `Vehicle ${vehicle.registrationNumber} is ${vehicle.verificationStatus}, not VERIFIED.`
      };
    }
    if (!vehicle.activeStatus) {
      return {
        eligible: false,
        reason: `Vehicle ${vehicle.registrationNumber} is currently inactive.`
      };
    }
    return { eligible: true };
  }

  static filterEligibleQuotations(
    quotations: TransportQuotationRecord[],
    now: Date = new Date()
  ): TransportQuotationRecord[] {
    return quotations
      .filter((q) => q.status === 'SUBMITTED' && new Date(q.validUntil).getTime() > now.getTime())
      .sort(
        (a, b) =>
          a.quotedTotalCostInr +
          a.loadingUnloadingCostInr -
          (b.quotedTotalCostInr + b.loadingUnloadingCostInr)
      );
  }
}
