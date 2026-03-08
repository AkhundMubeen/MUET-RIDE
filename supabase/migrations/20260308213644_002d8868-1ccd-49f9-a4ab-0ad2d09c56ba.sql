-- Add DELETE policy for rides table (needed for account deletion via service role already handles this,
-- but also add SELECT policy which is missing)
CREATE POLICY "Users can view their own rides"
ON public.rides
FOR SELECT TO authenticated
USING (
  (passenger_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
  OR
  (driver_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
);

CREATE POLICY "Users can delete their own rides"
ON public.rides
FOR DELETE TO authenticated
USING (
  passenger_id IN (SELECT id FROM profiles WHERE user_id = auth.uid())
);