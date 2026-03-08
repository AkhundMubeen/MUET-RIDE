-- Allow drivers to accept (claim) unassigned rides by setting themselves as driver_id
-- This fixes the case where UPDATE returns 204 but affects 0 rows due to RLS filtering.

DROP POLICY IF EXISTS "Drivers can accept unassigned rides" ON public.rides;

CREATE POLICY "Drivers can accept unassigned rides"
ON public.rides
FOR UPDATE
USING (
  driver_id IS NULL
  AND status IN ('pending', 'negotiating')
)
WITH CHECK (
  driver_id IN (
    SELECT p.id
    FROM public.profiles p
    WHERE p.user_id = auth.uid()
  )
  AND status = 'accepted'
);
