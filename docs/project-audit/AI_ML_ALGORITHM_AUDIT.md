# AI, ML & Algorithm Audit

- **Trained ML / RL Models**: **None** (`0` `.pkl`/`.onnx`/`.pt` files, `0` training pipelines).
- **Deterministic Math**: `NetProfitService` (`decimal.js`, `ROUND_HALF_UP`, largest-remainder paise allocation).
- **Operations Research**: `optimizer/main.py` uses Google OR-Tools `pywrapcp` for single-vehicle route ordering.
- **LLM Integrations**: OpenRouter / Gemini used in KrishiBot, Sahayak, Scanner, and `SmartMandiAiService` (explanations only, not financial calculations).
