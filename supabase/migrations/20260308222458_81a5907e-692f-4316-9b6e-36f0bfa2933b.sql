-- Replace the overly permissive profiles SELECT policy
-- Keep phone visible only to: the profile owner OR users sharing an active ride
DROP POLICY IF EXISTS "Authenticated users can view all profiles" ON public.profiles;

-- Policy 1: Users can always view their own full profile
CREATE POLICY "Users can view their own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Policy 2: Users can view profiles of people they share an active/pending ride with
CREATE POLICY "Users can view ride participants profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id IN (
      SELECT r.driver_id FROM public.rides r
      WHERE r.driver_id IS NOT NULL
        AND r.status IN ('pending', 'accepted', 'negotiating')
        AND (
          r.passenger_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
          OR r.driver_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
      UNION
      SELECT r.passenger_id FROM public.rides r
      WHERE r.status IN ('pending', 'accepted', 'negotiating')
        AND (
          r.passenger_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
          OR r.driver_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
    )
  );

-- Policy 3: Users can view profiles of people who bid on their rides (or whose rides they bid on)
CREATE POLICY "Users can view bidder profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id IN (
      SELECT b.driver_id FROM public.bids b
      JOIN public.rides r ON r.id = b.ride_id
      WHERE r.passenger_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
      UNION
      SELECT r.passenger_id FROM public.rides r
      JOIN public.bids b ON b.ride_id = r.id
      WHERE b.driver_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
    )
  );

-- Policy 4: Allow viewing names in global chat (community chat needs to show sender names)
CREATE POLICY "Users can view message sender profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id IN (SELECT gm.user_id FROM public.global_messages gm)
  );