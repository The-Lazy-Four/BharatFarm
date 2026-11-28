# Mathematical Foundation

- **Units**: `1 quintal = 100 kg`, `1 tonne = 1,000 kg`, `1 INR = 100 paise`, distance in `km` (meters for OSRM), time in `minutes`.
- **Saleable Quantity**: `Q_saleable = Q_harvested * (1 - L_i)` where `0 <= L_i < 1`.
- **Gross Revenue**: `R = Q_saleable * P_m` (`INR/quintal`).
- **Net Realization**: `N = R - (C_transport + C_loading + C_unloading + C_packaging + C_fees + C_commission + C_other)` using `decimal.js` (`ROUND_HALF_UP`, 2 decimal places).
- **Shared Cost Allocation**: Largest-remainder integer paise allocation (`sum(c_i_paise) == total_paise`).
