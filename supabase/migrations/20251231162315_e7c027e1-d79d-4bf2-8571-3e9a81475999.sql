-- Allow bid owners to delete their own bids (for expiration)
CREATE POLICY "Bid owners can delete their bids"
ON public.bids
FOR DELETE
USING (driver_id IN (
  SELECT profiles.id
  FROM profiles
  WHERE profiles.user_id = auth.uid()
));

-- Allow ride owners to delete bids on their rides (for expiration)
CREATE POLICY "Ride owners can delete bids on their rides"
ON public.bids
FOR DELETE
USING (EXISTS (
  SELECT 1
  FROM rides r
  WHERE r.id = bids.ride_id
  AND r.passenger_id IN (
    SELECT p.id
    FROM profiles p
    WHERE p.user_id = auth.uid()
  )
));