-- Allow passenger counter-offers to work by fixing bids status + update permissions

-- 1) Extend bids.status allowed values to include 'countered'
ALTER TABLE public.bids DROP CONSTRAINT IF EXISTS bids_status_check;
ALTER TABLE public.bids
  ADD CONSTRAINT bids_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text, 'countered'::text]));

-- 2) Let ride owners (passengers) update bids for their own rides (accept/decline/counter)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'bids'
      AND policyname = 'Ride owners can update bids on their rides'
  ) THEN
    CREATE POLICY "Ride owners can update bids on their rides"
    ON public.bids
    FOR UPDATE
    TO authenticated
    USING (
      EXISTS (
        SELECT 1
        FROM public.rides r
        WHERE r.id = bids.ride_id
          AND r.passenger_id IN (
            SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid()
          )
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1
        FROM public.rides r
        WHERE r.id = bids.ride_id
          AND r.passenger_id IN (
            SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid()
          )
      )
    );
  END IF;
END $$;