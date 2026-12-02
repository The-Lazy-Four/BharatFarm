import React, { useEffect, useState } from 'react';
import { FarmerPoolingService, CropListingDto, QuantityUnit } from '../farmerPooling.service';

export const FarmerListingsPage: React.FC = () => {
  const [listings, setListings] = useState<CropListingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [cropName, setCropName] = useState('Tomato');
  const [variety, setVariety] = useState('Hybrid');
  const [quantity, setQuantity] = useState('500');
  const [quantityUnit, setQuantityUnit] = useState<QuantityUnit>('kg');
  const [grade, setGrade] = useState('A');
  const [harvestDate, setHarvestDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [availabilityDate, setAvailabilityDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [pickupLocation, setPickupLocation] = useState('');
  const [preferredMandi, setPreferredMandi] = useState('Haldia APMC');
  const [expectedPrice, setExpectedPrice] = useState('24');
  const [district, setDistrict] = useState('Purba Medinipur');
  const [stateName, setStateName] = useState('West Bengal');

  const loadListings = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await FarmerPoolingService.getMyListings();
      setListings(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load crop listings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadListings();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Quantity must be a positive number.');
      return;
    }
    const factor = quantityUnit === 'tonne' ? 1000 : quantityUnit === 'quintal' ? 100 : 1;
    try {
      await FarmerPoolingService.createListing({
        cropName,
        variety,
        quantityKg: qtyNum * factor,
        quantityUnit,
        grade,
        harvestDate,
        availabilityDate,
        pickupLocation: pickupLocation || district,
        preferredMandi,
        expectedPricePerKg: Number(expectedPrice) || 1,
        district,
        state: stateName,
      });
      setSuccess('Crop listing created successfully.');
      setShowForm(false);
      await loadListings();
    } catch (err: any) {
      setError(err?.message || 'Failed to create listing.');
    }
  };

  const handleCancel = async (id: string) => {
    setError(null);
    setSuccess(null);
    try {
      await FarmerPoolingService.cancelListing(id);
      setSuccess('Listing cancelled.');
      await loadListings();
    } catch (err: any) {
      setError(err?.message || 'Failed to cancel listing.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Crop Listings</h1>
          <p className="text-sm text-slate-600">Manage your harvest inventory and availability for shared pools.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700"
        >
          {showForm ? 'Close Form' : '+ Create Crop Listing'}
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {success && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{success}</div>}

      {showForm && (
        <form onSubmit={handleCreate} className="p-4 sm:p-6 bg-white rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="text-sm">
            <span className="font-medium text-slate-700">Crop</span>
            <input value={cropName} onChange={(e) => setCropName(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Variety</span>
            <input value={variety} onChange={(e) => setVariety(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Quantity</span>
            <input type="number" min="0.01" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Unit</span>
            <select value={quantityUnit} onChange={(e) => setQuantityUnit(e.target.value as QuantityUnit)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
              <option value="kg">Kilogram (kg)</option>
              <option value="quintal">Quintal (100 kg)</option>
              <option value="tonne">Metric Tonne (1,000 kg)</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Quality Grade</span>
            <input value={grade} onChange={(e) => setGrade(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Preferred Mandi</span>
            <input value={preferredMandi} onChange={(e) => setPreferredMandi(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Harvest Date</span>
            <input type="date" value={harvestDate} onChange={(e) => setHarvestDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Availability Date</span>
            <input type="date" value={availabilityDate} onChange={(e) => setAvailabilityDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Pickup Location / Village</span>
            <input value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} placeholder="e.g. Haldia Block" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Expected Price (INR/kg, optional)</span>
            <input type="number" min="0" step="0.1" value={expectedPrice} onChange={(e) => setExpectedPrice(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">District</span>
            <input value={district} onChange={(e) => setDistrict(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">State</span>
            <input value={stateName} onChange={(e) => setStateName(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" className="px-5 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700">
              Save Listing
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="p-8 text-center text-slate-500">Loading your crop listings...</div>
      ) : listings.length === 0 ? (
        <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-slate-600">
          No crop listings yet. Click &ldquo;+ Create Crop Listing&rdquo; to add your harvest.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {listings.map((item) => {
            const id = item.listing_id || item.id || '';
            const status = item.status || item.listing_status || 'ACTIVE';
            return (
              <div key={id} className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">
                    {item.commodity || item.crop_name} {item.variety ? `(${item.variety})` : ''}
                  </h2>
                  <span className="text-xs px-2 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">{status}</span>
                </div>
                <p className="text-sm text-slate-600">
                  Available: <strong>{item.remaining_quantity_kg ?? item.quantity_kg} kg</strong> | Grade: {item.grade || 'FAQ'}
                </p>
                <p className="text-xs text-slate-500">
                  Mandi: {item.preferred_mandi || 'Any'} | Pickup: {item.pickup_location || 'Registered Farm'}
                </p>
                {status !== 'CANCELLED' && status !== 'SOLD' && id && (
                  <button
                    type="button"
                    onClick={() => handleCancel(id)}
                    className="text-xs text-red-600 hover:underline font-medium"
                  >
                    Cancel Listing
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
