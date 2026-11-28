# API Contract — `POST /api/smart-mandi/net-profit/compare`

## Request Body
```json
{
  "commodity": "Potato",
  "variety": "Jyoti",
  "grade": "FAQ",
  "quantityValue": 20,
  "quantityUnit": "quintal",
  "individualQuote": { "quotedAmountInr": 3200, "validUntil": "2026-12-01T00:00:00Z", "status": "ACCEPTED" },
  "pooledQuote": { "quotedAmountInr": 6000, "validUntil": "2026-12-01T00:00:00Z", "status": "ACCEPTED" },
  "poolMembers": [
    { "farmerId": "f1", "quantityQuintals": 20 },
    { "farmerId": "f2", "quantityQuintals": 30 }
  ],
  "lossEstimate": { "lossFraction": 0.03, "source": "farmer_estimate", "timestamp": "2026-11-29T00:00:00Z" },
  "costs": { "loadingInr": 200, "unloadingInr": 200, "packagingInr": 300, "mandiFeePercent": 1.5 }
}
```

## Response
Returns `calculationVersion`, `calculatedAt`, `commodity`, `harvestedQuintals`, `individualResults`, `pooledResults`, `poolingAllocation`, `poolingBenefitInr`, `poolingBenefitStatus`, `recommendedMarket`, `excludedMarkets`, and `explanation`.
