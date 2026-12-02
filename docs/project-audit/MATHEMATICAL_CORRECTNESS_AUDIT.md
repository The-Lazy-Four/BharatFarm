# MATHEMATICAL AND FINANCIAL AUDIT

## 1. Unit Consistency

| Unit / Conversion | Expected | Actual Implementation | Status |
|---|---|---|---|
| Quintal to kg | 1 quintal = 100 kg | `KG_PER_QUINTAL = new Decimal(100)` (`netProfit.service.ts:5`) | Verified |
| Tonne to kg | 1 tonne = 1,000 kg | Missing in `netProfit.service.ts` (`quantityUnit` only `'quintal' \| 'kg'`); only in `smartMandiAi.service.ts:81` | **Defect (P2)** |
| INR to paise | 1 INR = 100 paise | `allocatePooledTransportCost` (`netProfit.service.ts:191-192`) | Verified |
| AGMARKNET price units | Normalize `INR/Kg`, `INR/MT`, `INR/Quintal` | `compareMarkets` (`netProfit.service.ts:464`) passes `rec.modalPrice` verbatim ignoring `rec.unit` | **Defect (P0)** |

## 2. Harvest Loss, Gross Revenue, Net Realization, Break-Even

- **Harvest Loss (`netProfit.service.ts:274-289`)**: `qSaleable = qHarvested * (1 - lossFraction)` for `0 <= lossFraction < 1`. Missing/invalid defaults to `0` and marks `PROVISIONAL`.
- **Gross Revenue (`291`)**: `qSaleable * expectedPricePerQuintalInr` rounded to 2 dp (`ROUND_HALF_UP`).
- **Net Realization (`297-321`)**: `grossRevenue - (transport + loading + unloading + packaging + mandiFees + commission + other)`.
  - **Defect (P1)**: `expectedPricePerQuintalInr`, `harvestedQuintals`, and `costs.*` lack `Number.isFinite` and `>= 0` validation.
  - **Defect (P1)**: Missing transport quote defaults to `₹0` and `compareMarkets` (`483-520`) does not exclude `PROVISIONAL` markets, allowing `₹0` transport to beat valid pooled quotes.
- **Break-Even Price (`325-327`)**: Computes `totalCost / qSaleable`, which includes percentage-based `mandiFees` and `commission` evaluated at `expectedPricePerQuintalInr` (circularity). Exact break-even is $P_{BE} = \frac{\text{FixedCosts}}{Q_{\text{saleable}} \cdot (1 - r_{\text{fee}} - r_{\text{comm}})}$.

## 3. Shared Cost Allocation

- **`NetProfitService.allocatePooledTransportCost` (`167-246`)**: Uses `Decimal.js` + integer paise largest-remainder with deterministic `farmerId.localeCompare` tie-breaker. Guarantees $\sum C_i = C_{\text{total}}$.
- **`CostAllocationService.allocateGroupCost` (`costAllocation.service.ts:30-92`)**: Uses native JS `number` floating point and dumps rounding remainder onto the single largest-quantity farmer.

## 4. Hand-Calculated Verification Cases

1. **Harvest Loss & Net Return**: $Q=10$ qtl, $L=0.05 \Rightarrow Q_{\text{saleable}}=9.5$ qtl. Price $= ₹2,000$/qtl $\Rightarrow$ Gross $= ₹19,000$. Transport $= ₹1,000$, Mandi Fee $= 1\% = ₹190$, Commission $= 2\% = ₹380 \Rightarrow$ Total Cost $= ₹1,570 \Rightarrow$ Net $= ₹17,430$. Matches `calculateBreakdown`.
2. **Exact Break-Even vs Implemented**: With Fixed $= ₹1,000$, $Q_{\text{saleable}}=9.5$, $r=3\%$: Exact $P_{BE} = 1000 / (9.5 \times 0.97) = ₹108.52$/qtl. Implemented uses `totalCost` at $P=2000$: $1570 / 9.5 = ₹165.26$/qtl (overstates break-even by ₹56.74/qtl).
3. **Largest-Remainder Paise Allocation**: Total $= ₹100.00$ ($10,000$ paise), 3 farmers with equal $Q=10$ qtl: each gets $3,333$ paise + remainder $1$ paise to first sorted `farmerId` $\Rightarrow ₹33.34, ₹33.33, ₹33.33$ (sum $= ₹100.00$). Matches `allocatePooledTransportCost`.
4. **AGMARKNET Unit Bug**: Record with `modalPrice = 25`, `unit = 'INR/Kg'` ($= ₹2,500$/qtl) is treated by `compareMarkets` as $₹25$/qtl (100× undercount).
5. **Invalid `nowIso` (`netProfit.service.ts:372, 528`)**: Unparseable `nowIso` produces `nowMs = NaN`, bypassing expiry checks and throwing `RangeError` at `toISOString()`.
