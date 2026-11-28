# RLS Permission Matrix

| Entity | Farmer | Transporter | Admin | Backend Ingestion |
|---|---|---|---|---|
| `decision_logs` | Read/Insert own (`farmer_user_id = auth.uid()`) | Denied | Read all (`is_transport_admin()`) | Service role |
| `farmer_payouts` | Read own (`farmer_user_id = auth.uid()`) | Denied | Manage all | Service role |
| `buyer_orders` | Read verified/open | Read verified/open | Manage all | Service role |
| `mandi_price_snapshots` | Read only (`authenticated`) | Read only (`authenticated`) | Read only | Upsert via service role |
| `transport_provider_profiles` | Read own if provider | Read/Update own | Manage all | Service role |
