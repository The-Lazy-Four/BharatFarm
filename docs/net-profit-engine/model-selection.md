# Future Forecasting Model-Selection Procedure

BharatFarm does **not** train or deploy XGBoost, Random Forest, LSTM, or ARIMA in Phase 1 because sufficient verified historical operational data does not yet exist.

## Evaluation Protocol (Future Phase)
1. **Baselines**: Naive latest-observation baseline and seasonal naive baseline.
2. **Candidate Models**: ARIMA/SARIMA, Gradient Boosting (XGBoost/LightGBM) once sufficient commodity-market history is collected.
3. **Validation**: Rolling-origin / walk-forward cross-validation (`sklearn.model_selection.TimeSeriesSplit`) to prevent temporal leakage.
4. **Metrics**: MAE, RMSE, and MAPE/sMAPE at the commodity-and-market level.
5. **Promotion Gate**: A model is promoted only if it demonstrates a repeatable, statistically meaningful improvement over the naive baseline without data leakage.
