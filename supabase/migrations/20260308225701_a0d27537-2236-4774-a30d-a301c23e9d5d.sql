
-- Drop the overly restrictive policy
DROP POLICY IF EXISTS "Passengers can update their own rides" ON public.rides;

-- Passengers can: cancel rides, update status back to pending from negotiating
CREATE POLICY "Passengers can manage their own rides"
ON public.rides FOR UPDATE TO authenticated
USING (passenger_id = public.get_current_profile_id())
WITH CHECK (passenger_id = public.get_current_profile_id());

-- Drivers can set status to 'negotiating' on unassigned rides (counter-offer flow)
CREATE POLICY "Drivers can negotiate unassigned rides"
ON public.rides FOR UPDATE TO authenticated
USING (driver_id IS NULL AND status IN ('pending', 'negotiating'))
WITH CHECK (status = 'negotiating');
