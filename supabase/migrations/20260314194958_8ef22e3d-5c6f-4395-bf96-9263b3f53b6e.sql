CREATE POLICY "Passengers can counter offer on their rides"
ON public.rides
FOR UPDATE
TO authenticated
USING (
  passenger_id = get_current_profile_id()
  AND status IN ('negotiating', 'pending')
)
WITH CHECK (
  passenger_id = get_current_profile_id()
  AND status IN ('pending', 'negotiating')
  AND driver_id IS NULL
);