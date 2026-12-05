import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FarmerPoolingService, CropListingDto, QuantityUnit } from '../farmerPooling.service';

export const FarmerListingsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo') || '';
  const returnPoolId = searchParams.get('poolId') || '';
  const paramMandi = searchParams.get('mandi') || '';
  const paramDistrict = searchParams.get('district') || '';
  const paramState = searchParams.get('state') || '';

  const [listings, setListings] = useState<CropListingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(returnTo === 'create-pool' || returnTo === 'pool');

  const [cropName, setCropName] = useState('Tomato');
  const [variety, setVariety] = useState('Hybrid');
  const [quantity, setQuantity] = useState('500');
  const [quantityUnit, setQuantityUnit] = useState<QuantityUnit>('kg');
  const [grade, setGrade] = useState('A');
  const [harvestDate, setHarvestDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [availabilityDate, setAvailabilityDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [pickupLocation, setPickupLocation] = useState('');
  const [preferredMandi, setPreferredMandi] = useState(paramMandi || 'Haldia APMC');
  const [expectedPrice, setExpectedPrice] = useState('24');
  const [district, setDistrict] = useState(paramDistrict || 'Purba Medinipur');
  const [stateName, setStateName] = useState(paramState || 'West Bengal');
  const [needsFarm, setNeedsFarm] = useState(false);
  const [farmName, setFarmName] = useState('My Farm');
  const [savingFarm, setSavingFarm] = useState(false);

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
      if (returnTo === 'create-pool') {
        navigate(`/farmer-pooling/create?mandi=${encodeURIComponent(preferredMandi)}&district=${encodeURIComponent(district)}&state=${encodeURIComponent(stateName)}&step=1`);
      } else if (returnTo === 'pool' && returnPoolId) {
        navigate(`/farmer-pooling/pools/${encodeURIComponent(returnPoolId)}`);
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to create listing.';
      setError(msg);
      if (msg.toLowerCase().includes('farm setup is required')) {
        setNeedsFarm(true);
      }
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
      {needsFarm && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="text-sm font-semibold text-amber-900">Register your farm first (one-time setup)</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input value={farmName} onChange={(e) => setFarmName(e.target.value)} placeholder="Farm name" className="rounded-lg border border-amber-300 px-3 py-2 text-sm bg-white" />
            <input value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} placeholder="Village" className="rounded-lg border border-amber-300 px-3 py-2 text-sm bg-white" />
            <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="District" className="rounded-lg border border-amber-300 px-3 py-2 text-sm bg-white" />
          </div>
          <button
            type="button"
            disabled={savingFarm}
            onClick={async () => {
              setSavingFarm(true);
              setError(null);
              try {
                await FarmerPoolingService.registerFarm({
                  farmName: farmName.trim() || 'My Farm',
                  village: pickupLocation.trim() || district,
                  district,
                  state: stateName,
                  totalAreaAcres: 1,
                });
                setNeedsFarm(false);
                setSuccess('Farm registered! Now click Save Listing again.');
              } catch (e: any) {
                setError(e?.message || 'Failed to register farm.');
              } finally {
                setSavingFarm(false);
              }
            }}
            className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
          >
            {savingFarm ? 'Registering…' : 'Register Farm'}
          </button>
        </div>
      )}
      {success && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{success}</div>}

      {showForm && (
        <form onSubmit={handleCreate} className="p-4 sm:p-6 bg-white rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="text-sm">
            <span className="font-medium text-slate-700">Crop</span>
            <input
              list="bf-crop-options"
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              placeholder="Type crop name (e.g. Tomato, Potato, Paddy)"
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <datalist id="bf-crop-options">
              <option value="Tomato" />
              <option value="Potato" />
              <option value="Onion" />
              <option value="Paddy (Dhan)" />
              <option value="Wheat" />
              <option value="Mustard" />
              <option value="Cabbage" />
              <option value="Cauliflower" />
              <option value="Brinjal" />
              <option value="Green Chilli" />
              <option value="Mango" />
              <option value="Banana" />
            </datalist>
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
            <span className="font-medium text-slate-700">Harvest Date</span>
            <input type="date" value={harvestDate} onChange={(e) => setHarvestDate(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Available Date</span>
            <input type="date" value={availabilityDate} onChange={(e) => setAvailabilityDate(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="font-medium text-slate-700">Village / Pickup Address</span>
            <input value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} placeholder={`Auto-filled from ${district}, ${stateName} if left blank`} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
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
