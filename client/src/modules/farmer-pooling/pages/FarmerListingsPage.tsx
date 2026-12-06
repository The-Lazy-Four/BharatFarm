import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FarmerPoolingService, CropListingDto, QuantityUnit } from '../farmerPooling.service';
import { useLanguage } from '../../../context/LanguageContext';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';

export const FarmerListingsPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo') || '';
  const returnPoolId = searchParams.get('poolId') || '';
  const paramMandi = searchParams.get('mandi') || '';
  const paramDistrict = searchParams.get('district') || '';
  const paramState = searchParams.get('state') || '';

  const [listings, setListings] = useState<CropListingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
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
      setError(err?.message || t('pooling.listings.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadListings();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccess(null);
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError(t('pooling.listings.positiveQtyError'));
      return;
    }
    const factor = quantityUnit === 'tonne' ? 1000 : quantityUnit === 'quintal' ? 100 : 1;
    setSubmitting(true);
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
      setSuccess(t('pooling.listings.createSuccess'));
      setShowForm(false);
      await loadListings();
      if (returnTo === 'create-pool') {
        navigate(`/farmer-pooling/create?mandi=${encodeURIComponent(preferredMandi)}&district=${encodeURIComponent(district)}&state=${encodeURIComponent(stateName)}&step=1`);
      } else if (returnTo === 'pool' && returnPoolId) {
        navigate(`/farmer-pooling/pools/${encodeURIComponent(returnPoolId)}`);
      }
    } catch (err: any) {
      const msg = err?.message || t('pooling.listings.createError');
      setError(msg);
      if (msg.toLowerCase().includes('farm setup is required')) {
        setNeedsFarm(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    setError(null);
    setSuccess(null);
    try {
      await FarmerPoolingService.cancelListing(id);
      setSuccess(t('pooling.listings.cancelSuccess'));
      await loadListings();
    } catch (err: any) {
      setError(err?.message || t('pooling.listings.cancelError'));
    }
  };

  return (
    <DesktopPageFrame>
    <div className="max-w-5xl mx-auto p-4 sm:p-6 pb-24 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('pooling.listings.title')}</h1>
          <p className="text-sm text-slate-600">{t('pooling.listings.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700"
        >
          {showForm ? t('pooling.listings.closeForm') : t('pooling.listings.createBtn')}
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {needsFarm && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="text-sm font-semibold text-amber-900">{t('pooling.listings.registerFarmTitle')}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input value={farmName} onChange={(e) => setFarmName(e.target.value)} placeholder={t('pooling.listings.farmNamePlaceholder')} className="rounded-lg border border-amber-300 px-3 py-2 text-sm bg-white" />
            <input value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} placeholder={t('pooling.listings.villagePlaceholder')} className="rounded-lg border border-amber-300 px-3 py-2 text-sm bg-white" />
            <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder={t('pooling.listings.districtPlaceholder')} className="rounded-lg border border-amber-300 px-3 py-2 text-sm bg-white" />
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
                setSuccess(t('pooling.listings.farmRegisteredSuccess'));
              } catch (e: any) {
                setError(e?.message || t('pooling.listings.farmRegisterError'));
              } finally {
                setSavingFarm(false);
              }
            }}
            className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
          >
            {savingFarm ? t('pooling.listings.registeringFarm') : t('pooling.listings.registerFarmBtn')}
          </button>
        </div>
      )}
      {success && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{success}</div>}

      {showForm && (
        <form onSubmit={handleCreate} className="p-4 sm:p-6 bg-white rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="text-sm">
            <span className="font-medium text-slate-700">{t('pooling.listings.cropLabel')}</span>
            <input
              list="bf-crop-options"
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              placeholder={t('pooling.listings.cropPlaceholder')}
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
            <span className="font-medium text-slate-700">{t('pooling.listings.quantityLabel')}</span>
            <input type="number" min="0.01" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">{t('pooling.listings.unitLabel')}</span>
            <select value={quantityUnit} onChange={(e) => setQuantityUnit(e.target.value as QuantityUnit)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
              <option value="kg">{t('pooling.listings.unitKg')}</option>
              <option value="quintal">{t('pooling.listings.unitQuintal')}</option>
              <option value="tonne">{t('pooling.listings.unitTonne')}</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">{t('pooling.listings.harvestDateLabel')}</span>
            <input type="date" value={harvestDate} onChange={(e) => setHarvestDate(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">{t('pooling.listings.availableDateLabel')}</span>
            <input type="date" value={availabilityDate} onChange={(e) => setAvailabilityDate(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="font-medium text-slate-700">{t('pooling.listings.pickupAddressLabel')}</span>
            <input value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} placeholder={`${t('pooling.listings.pickupPlaceholder')} (${district}, ${stateName})`} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" className="px-5 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700">
              {t('pooling.listings.saveListing')}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="p-8 text-center text-slate-500">{t('pooling.listings.loading')}</div>
      ) : listings.length === 0 ? (
        <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-slate-600">
          {t('pooling.listings.empty')}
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
                  {t('pooling.listings.available')} <strong>{item.remaining_quantity_kg ?? item.quantity_kg} kg</strong> | {t('pooling.listings.grade')} {item.grade || 'FAQ'}
                </p>
                <p className="text-xs text-slate-500">
                  {t('pooling.listings.mandi')} {item.preferred_mandi || t('pooling.listings.any')} | {t('pooling.listings.pickup')} {item.pickup_location || t('pooling.listings.registeredFarm')}
                </p>
                {status !== 'CANCELLED' && status !== 'SOLD' && id && (
                  <button
                    type="button"
                    onClick={() => handleCancel(id)}
                    className="text-xs text-red-600 hover:underline font-medium"
                  >
                    {t('pooling.listings.cancelListing')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
    <MobileBottomNav />
    </DesktopPageFrame>
  );
};
