
-- Fix 1: Allow drivers to see pending/negotiating rides in the feed
-- Drop the overly restrictive SELECT policy on rides
DROP POLICY IF EXISTS "Users can view their own rides" ON public.rides;

-- Recreate as PERMISSIVE: users can see their own rides
CREATE POLICY "Users can view their own rides"
ON public.rides FOR SELECT TO authenticated
USING ((passenger_id = get_current_profile_id()) OR (driver_id = get_current_profile_id()));

-- Add policy: drivers can see available pending/negotiating rides
CREATE POLICY "Drivers can view available rides"
ON public.rides FOR SELECT TO authenticated
USING (status IN ('pending', 'negotiating'));

-- Fix 2: Profiles SELECT policies are all RESTRICTIVE, meaning ALL must pass simultaneously.
-- They should be PERMISSIVE so ANY one grants access.
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view ride participants profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view bidder profiles" ON public.profiles;

-- Recreate as PERMISSIVE (default)
CREATE POLICY "Users can view their own profile"
ON public.profiles FOR SELECT TO authenticated
USING (id = get_current_profile_id());

CREATE POLICY "Users can view ride participants profiles"
ON public.profiles FOR SELECT TO authenticated
USING (id IN (
  SELECT r.driver_id FROM rides r
  WHERE r.driver_id IS NOT NULL
    AND r.status = ANY (ARRAY['pending','accepted','negotiating'])
    AND (r.passenger_id = get_current_profile_id() OR r.driver_id = get_current_profile_id())
  UNION
  SELECT r.passenger_id FROM rides r
  WHERE r.status = ANY (ARRAY['pending','accepted','negotiating'])
    AND (r.passenger_id = get_current_profile_id() OR r.driver_id = get_current_profile_id())
));

CREATE POLICY "Users can view bidder profiles"
ON public.profiles FOR SELECT TO authenticated
USING (id IN (
  SELECT b.driver_id FROM bids b JOIN rides r ON r.id = b.ride_id
  WHERE r.passenger_id = get_current_profile_id()
  UNION
  SELECT r.passenger_id FROM rides r JOIN bids b ON b.ride_id = r.id
  WHERE b.driver_id = get_current_profile_id()
));

-- Add policy: users can see profiles of passengers on pending rides (for driver feed)
CREATE POLICY "Users can view pending ride passenger profiles"
ON public.profiles FOR SELECT TO authenticated
USING (id IN (
  SELECT r.passenger_id FROM rides r
  WHERE r.status IN ('pending', 'negotiating')
));

-- Fix 3: Bids SELECT is RESTRICTIVE, change to PERMISSIVE
DROP POLICY IF EXISTS "Users can view relevant bids" ON public.bids;

CREATE POLICY "Users can view relevant bids"
ON public.bids FOR SELECT TO authenticated
USING (
  driver_id = get_current_profile_id()
  OR ride_id IN (SELECT r.id FROM rides r WHERE r.passenger_id = get_current_profile_id())
);

-- Fix 4: Bids INSERT/UPDATE/DELETE are RESTRICTIVE but there are pairs that should be PERMISSIVE
-- (e.g., both bid owner AND ride owner can update/delete - these need OR logic = PERMISSIVE)
DROP POLICY IF EXISTS "Drivers can create bids" ON public.bids;
DROP POLICY IF EXISTS "Bid owners can update their bids" ON public.bids;
DROP POLICY IF EXISTS "Ride owners can update bids on their rides" ON public.bids;
DROP POLICY IF EXISTS "Bid owners can delete their bids" ON public.bids;
DROP POLICY IF EXISTS "Ride owners can delete bids on their rides" ON public.bids;

CREATE POLICY "Drivers can create bids"
ON public.bids FOR INSERT TO authenticated
WITH CHECK (driver_id = get_current_profile_id());

CREATE POLICY "Bid owners can update their bids"
ON public.bids FOR UPDATE TO authenticated
USING (driver_id = get_current_profile_id());

CREATE POLICY "Ride owners can update bids on their rides"
ON public.bids FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM rides r WHERE r.id = bids.ride_id AND r.passenger_id = get_current_profile_id()))
WITH CHECK (EXISTS (SELECT 1 FROM rides r WHERE r.id = bids.ride_id AND r.passenger_id = get_current_profile_id()));

CREATE POLICY "Bid owners can delete their bids"
ON public.bids FOR DELETE TO authenticated
USING (driver_id = get_current_profile_id());

CREATE POLICY "Ride owners can delete bids on their rides"
ON public.bids FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM rides r WHERE r.id = bids.ride_id AND r.passenger_id = get_current_profile_id()));
