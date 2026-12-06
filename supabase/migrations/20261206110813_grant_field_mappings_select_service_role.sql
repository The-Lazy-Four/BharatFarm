-- The market map reads registered field geometry with the backend's
-- service-role client. Do not expose field mappings to anon/authenticated;
-- the table's existing owner RLS policies remain enabled for user clients.
GRANT SELECT ON TABLE public.field_mappings TO service_role;
