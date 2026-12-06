-- These trigger functions only update NEW.updated_at and use pg_catalog functions.
-- Pinning search_path prevents object-shadowing through caller-controlled schemas.
ALTER FUNCTION public.update_field_mappings_updated_at()
  SET search_path = pg_catalog;

ALTER FUNCTION public.update_push_subscription_updated_at()
  SET search_path = pg_catalog;
