# Data Provenance

- **AGMARKNET / data.gov.in**: Resource `9ef84268-d588-465a-a308-a864a43d0070` (`https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070`). Daily wholesale min/max/modal prices. Historical archive records are explicitly flagged `isHistorical: true` and excluded from live selling price calculations.
- **Buyer Orders**: Verified, open `buyer_orders` records, kept strictly separate from mandi arrivals.
- **Post-Harvest Loss**: Reference context from MoFPI / PIB (`phl_study_final_report_07.12.2022_2.pdf`, `PRID=2202875`). National percentages are not automatically applied as trip-specific predictions; explicit loss estimates or `UNAVAILABLE` are used.
- **Transport Costs**: Accepted `transport_quotes` or explicitly labelled estimates. Illustrative hardcoded assumptions (`₹150`, `₹12/km`, `₹0.80/kg`) are not used.
