-- Migration 023: Add owner UPDATE policy on buyer_profiles
-- Allows buyers to update their own profile while keeping verification_status unchanged
-- (enforce_admin_verification_status trigger also blocks non-admin verification_status changes).
BEGIN;

DROP POLICY IF EXISTS "buyer_profiles_own_update" ON public.buyer_profiles;
CREATE POLICY "buyer_profiles_own_update" ON public.buyer_profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status = (
      SELECT bp.verification_status
      FROM public.buyer_profiles bp
      WHERE bp.buyer_id = buyer_profiles.buyer_id
    )
  );

COMMIT;
