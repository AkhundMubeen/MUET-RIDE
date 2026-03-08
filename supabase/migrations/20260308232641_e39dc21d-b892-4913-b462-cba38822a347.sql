-- FIX 1: Restrict passenger UPDATE policy to only allow status changes (cancel/revert), not driver_id
DROP POLICY IF EXISTS "Passengers can manage their own rides" ON public.rides;

CREATE POLICY "Passengers can cancel their own rides"
ON public.rides FOR UPDATE TO authenticated
USING (passenger_id = public.get_current_profile_id() AND status IN ('pending', 'negotiating'))
WITH CHECK (
  passenger_id = public.get_current_profile_id()
  AND status = 'cancelled'
  AND driver_id IS NULL
);

-- FIX 2: Enable RLS on chat_sender_profiles view (grant only to authenticated)
-- Views don't support RLS directly, but we can revoke anon access
REVOKE ALL ON public.chat_sender_profiles FROM anon;
REVOKE ALL ON public.chat_sender_profiles FROM public;