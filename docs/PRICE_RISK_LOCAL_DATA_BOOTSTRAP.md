# BharatFarm Price Risk — Local Dataset Bootstrap

This patch makes the Python Crop Market Risk engine prefer locally ingested West Bengal mandi history and DES/UPAg APY statistics. It also adds an aggregate-only Supabase farmer-supply adapter.

## What this patch does

1. Downloads yearly AGMARKNET-attributed Parquet files from the Hugging Face compilation, filters them to West Bengal, normalizes columns and saves a compact Parquet file.
2. Imports a West Bengal district/crop/season APY export (DES/UPAg, exposed through Dataful dataset 5607) into a canonical CSV.
3. Uses annual district/crop median modal prices, not daily rows, for empirical risk. The engine requires at least **8 distinct calendar years** before it returns a below-break-even probability.
4. Uses DES APY only as a historical district crop-area baseline.
5. Adds a Supabase adapter that aggregates registered crop presence and active crop listings without exposing farmer PII.
6. Adds `/crop-market-risk/data-status`.
7. Makes `/predict/price` load local market history when the caller sends no price array, and recursively forecasts the requested horizon.

## Data sources and caveats

### Historical mandi prices

- Dataset page: https://huggingface.co/datasets/DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026
- 26 yearly Parquet files, reported coverage 2001–2026 and about 75.96 million records.
- The dataset card says its original source is AGMARKNET / data.gov.in, but the Hugging Face licence field is `other`. Review its terms before using the data in a public redistribution or commercial deployment.
- This project downloads only selected years and only retains the West Bengal normalized slice. It does not bundle the upstream raw files.

### Crop APY

- Dataset page: https://dataful.in/datasets/5607/
- Metadata: West Bengal district, crop, season, year APY; 16,010 rows; 1997-98 to 2023-24; source attributed to DES, Ministry of Agriculture and UPAg.
- Download the CSV from the dataset page after reviewing its terms, then import it with the command below.
- APY is annual district-level area/production/yield, not current-season farm intention. The importer recomputes yield as production tonnes / area hectares to avoid ambiguous source display units.

### BharatFarm farmer records

The Supabase adapter reads:
- `farmer_farms`: district, state and coordinates.
- `profiles.primary_crops`: farmer-declared crop presence.
- `crop_listings`: active listing quantity and farmgate offer.

It returns counts and aggregates only. It does not expose farmer identities. It does **not** treat all farm acreage as acreage planted to a given crop. It does not treat primary-crop declarations as proof of current sowing. Active listings are current offered inventory, not predicted future harvest.

## Install

From the repository root:

```bash
cd optimizer
python -m pip install -r requirements.txt
cd ..
```

The patch adds `pyarrow` and `huggingface_hub` to `optimizer/requirements.txt`.

## Download West Bengal mandi history

Review the upstream dataset card and licence. If permitted:

```bash
python -m optimizer.data_pipeline.download_historical_mandi \
  --start-year 2015 \
  --end-year 2025 \
  --accept-third-party-license
```

This downloads yearly files one at a time, filters to West Bengal, writes:

- `data/processed/mandi/mandi_prices_west_bengal.parquet`
- `data/manifests/mandi_historical_wb_manifest.json`

The default is 2015–2025. Increase the range if you need more history; selected year coverage is recorded in the manifest. Missing years are reported rather than fabricated.

## Import the West Bengal APY CSV

1. Open https://dataful.in/datasets/5607/
2. Download the CSV and save it locally, for example `data/raw/apy_west_bengal.csv`.
3. Run:

```bash
python -m optimizer.data_pipeline.import_wb_apy data/raw/apy_west_bengal.csv
```

This writes:

- `data/processed/crop_statistics/apy_west_bengal_normalized.csv`
- `data/manifests/crop_des_apy_wb_manifest.json`

## Wire the Supabase aggregate into the existing Node → Python request

The new helper is `server/src/services/cropRiskLocalData.service.ts`.

In the existing authenticated crop-risk controller, after validating the farmer's crop, district, state, location and radius, call:

```ts
import { getLocalCropSupplyContext } from '../services/cropRiskLocalData.service.js';

const localSupply = await getLocalCropSupplyContext({
  crop,
  district,
  state,
  latitude,
  longitude,
  radiusKm: 10,
});

const pythonPayload = {
  ...existingValidatedPythonPayload,
  // Keep this 0 unless you have a crop-specific planted-area record.
  confirmed_nearby_area_acres: 0,
  nearby_registered_farmer_count: localSupply.registeredFarmerCount,
  nearby_active_listing_count: localSupply.activeListingCount,
  nearby_confirmed_supply_kg: localSupply.confirmedSupplyKg,
  nearby_weighted_farmgate_price_inr_per_kg: localSupply.weightedFarmgatePriceInrPerKg,
};
```

Keep the existing authenticated Node gateway and internal Python token. Do not call the optimizer directly from the browser. If the controller uses a different request variable naming convention, map the same fields without changing the public frontend contract.

The Python `CropRiskAnalyzeRequest` schema accepts the aggregate fields above. The what-if route also preserves them.

## Verify

From `optimizer/`:

```bash
python -m pytest tests -q
```

After dataset import, inspect:

```bash
curl -H "x-internal-token: $OPTIMIZER_INTERNAL_TOKEN" \
  http://localhost:8000/crop-market-risk/data-status
```

Then call the authenticated Node API from the frontend and verify:
- price provenance identifies the local Parquet file;
- APY provenance identifies the normalized DES/UPAg file;
- farmer supply is labelled as registered crop declarations / active listings;
- fewer than 8 distinct annual price medians returns `INSUFFICIENT_EVIDENCE` and `probability_below_breakeven: null`;
- no mock values are returned when any dataset is absent.

## Model interpretation

This is a **local-data-backed empirical baseline**, not a trained ML model. It can calculate indicative break-even, median historical price, downside percentile and volatility. It only reports an empirical below-break-even probability when there are at least eight distinct calendar-year aggregates. Calendar-year medians are still not crop-specific harvest-window outcomes; adding a verified crop calendar and market-level validation is a later improvement.
