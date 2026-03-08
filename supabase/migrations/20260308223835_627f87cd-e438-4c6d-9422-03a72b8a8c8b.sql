
-- Create a security definer function to get current user's profile ID
-- This breaks the infinite recursion in profiles RLS policies
CREATE OR REPLACE FUNCTION public.get_current_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.profiles WHERE user_id = auth.uid() LIMIT 1
$$;

-- Now rewrite ALL profiles SELECT policies to use this function instead of subquerying profiles

-- Drop existing problematic policies
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view ride participants profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view bidder profiles" ON public.profiles;

-- Recreate: own profile
CREATE POLICY "Users can view their own profile"
ON public.profiles FOR SELECT TO authenticated
USING (id = public.get_current_profile_id());

-- Recreate: ride participants
CREATE POLICY "Users can view ride participants profiles"
ON public.profiles FOR SELECT TO authenticated
USING (
  id IN (
    SELECT r.driver_id FROM rides r
    WHERE r.driver_id IS NOT NULL
      AND r.status IN ('pending', 'accepted', 'negotiating')
      AND (r.passenger_id = public.get_current_profile_id() OR r.driver_id = public.get_current_profile_id())
    UNION
    SELECT r.passenger_id FROM rides r
    WHERE r.status IN ('pending', 'accepted', 'negotiating')
      AND (r.passenger_id = public.get_current_profile_id() OR r.driver_id = public.get_current_profile_id())
  )
);

-- Recreate: bidder profiles
CREATE POLICY "Users can view bidder profiles"
ON public.profiles FOR SELECT TO authenticated
USING (
  id IN (
    SELECT b.driver_id FROM bids b
    JOIN rides r ON r.id = b.ride_id
    WHERE r.passenger_id = public.get_current_profile_id()
    UNION
    SELECT r.passenger_id FROM rides r
    JOIN bids b ON b.ride_id = r.id
    WHERE b.driver_id = public.get_current_profile_id()
  )
);

-- Also fix UPDATE and DELETE policies that reference profiles
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
ON public.profiles FOR UPDATE TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;
CREATE POLICY "Users can delete their own profile"
ON public.profiles FOR DELETE TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

-- Also fix other tables that subquery profiles in their policies

-- Fix bids policies
DROP POLICY IF EXISTS "Drivers can create bids" ON public.bids;
CREATE POLICY "Drivers can create bids"
ON public.bids FOR INSERT TO authenticated
WITH CHECK (driver_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Bid owners can update their bids" ON public.bids;
CREATE POLICY "Bid owners can update their bids"
ON public.bids FOR UPDATE TO authenticated
USING (driver_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Ride owners can update bids on their rides" ON public.bids;
CREATE POLICY "Ride owners can update bids on their rides"
ON public.bids FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM rides r WHERE r.id = bids.ride_id AND r.passenger_id = public.get_current_profile_id()))
WITH CHECK (EXISTS (SELECT 1 FROM rides r WHERE r.id = bids.ride_id AND r.passenger_id = public.get_current_profile_id()));

DROP POLICY IF EXISTS "Bid owners can delete their bids" ON public.bids;
CREATE POLICY "Bid owners can delete their bids"
ON public.bids FOR DELETE TO authenticated
USING (driver_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Ride owners can delete bids on their rides" ON public.bids;
CREATE POLICY "Ride owners can delete bids on their rides"
ON public.bids FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM rides r WHERE r.id = bids.ride_id AND r.passenger_id = public.get_current_profile_id()));

DROP POLICY IF EXISTS "Users can view relevant bids" ON public.bids;
CREATE POLICY "Users can view relevant bids"
ON public.bids FOR SELECT TO authenticated
USING (
  driver_id = public.get_current_profile_id()
  OR ride_id IN (SELECT r.id FROM rides r WHERE r.passenger_id = public.get_current_profile_id())
);

-- Fix rides policies
DROP POLICY IF EXISTS "Users can create rides" ON public.rides;
CREATE POLICY "Users can create rides"
ON public.rides FOR INSERT TO authenticated
WITH CHECK (passenger_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Ride owners and drivers can update rides" ON public.rides;
CREATE POLICY "Ride owners and drivers can update rides"
ON public.rides FOR UPDATE TO authenticated
USING (passenger_id = public.get_current_profile_id() OR driver_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Users can view their own rides" ON public.rides;
CREATE POLICY "Users can view their own rides"
ON public.rides FOR SELECT TO authenticated
USING (passenger_id = public.get_current_profile_id() OR driver_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Users can delete their own rides" ON public.rides;
CREATE POLICY "Users can delete their own rides"
ON public.rides FOR DELETE TO authenticated
USING (passenger_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Drivers can accept unassigned rides" ON public.rides;
CREATE POLICY "Drivers can accept unassigned rides"
ON public.rides FOR UPDATE TO authenticated
USING (driver_id IS NULL AND status IN ('pending', 'negotiating'))
WITH CHECK (driver_id = public.get_current_profile_id() AND status = 'accepted');

-- Fix driver_locations policies
DROP POLICY IF EXISTS "Drivers can manage their location" ON public.driver_locations;
CREATE POLICY "Drivers can manage their location"
ON public.driver_locations FOR ALL TO authenticated
USING (driver_id = public.get_current_profile_id())
WITH CHECK (driver_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Passengers can view driver location for their rides" ON public.driver_locations;
CREATE POLICY "Passengers can view driver location for their rides"
ON public.driver_locations FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM rides r WHERE r.id = driver_locations.ride_id AND r.passenger_id = public.get_current_profile_id()));

-- Fix global_messages policies
DROP POLICY IF EXISTS "Authenticated users can insert messages" ON public.global_messages;
CREATE POLICY "Authenticated users can insert messages"
ON public.global_messages FOR INSERT TO authenticated
WITH CHECK (user_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Authenticated users can delete their own old messages" ON public.global_messages;
CREATE POLICY "Authenticated users can delete their own old messages"
ON public.global_messages FOR DELETE TO authenticated
USING (created_at < (now() - '15 days'::interval) AND user_id = public.get_current_profile_id());

-- Fix message_reactions policies
DROP POLICY IF EXISTS "Users can add reactions" ON public.message_reactions;
CREATE POLICY "Users can add reactions"
ON public.message_reactions FOR INSERT TO authenticated
WITH CHECK (user_id = public.get_current_profile_id());

DROP POLICY IF EXISTS "Users can remove their own reactions" ON public.message_reactions;
CREATE POLICY "Users can remove their own reactions"
ON public.message_reactions FOR DELETE TO authenticated
USING (user_id = public.get_current_profile_id());

-- Fix ride_chat policies
DROP POLICY IF EXISTS "Users can view chat for their rides" ON public.ride_chat;
CREATE POLICY "Users can view chat for their rides"
ON public.ride_chat FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM rides r WHERE r.id = ride_chat.ride_id
  AND (r.passenger_id = public.get_current_profile_id() OR r.driver_id = public.get_current_profile_id())));

DROP POLICY IF EXISTS "Users can send chat messages for their rides" ON public.ride_chat;
CREATE POLICY "Users can send chat messages for their rides"
ON public.ride_chat FOR INSERT TO authenticated
WITH CHECK (
  sender_id = public.get_current_profile_id()
  AND EXISTS (SELECT 1 FROM rides r WHERE r.id = ride_chat.ride_id AND r.status = 'accepted'
    AND (r.passenger_id = public.get_current_profile_id() OR r.driver_id = public.get_current_profile_id()))
);

DROP POLICY IF EXISTS "Users can delete their own messages" ON public.ride_chat;
CREATE POLICY "Users can delete their own messages"
ON public.ride_chat FOR DELETE TO authenticated
USING (sender_id = public.get_current_profile_id());

-- Fix ride_chat_reactions policies
DROP POLICY IF EXISTS "Users can view ride chat reactions" ON public.ride_chat_reactions;
CREATE POLICY "Users can view ride chat reactions"
ON public.ride_chat_reactions FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM ride_chat rc JOIN rides r ON r.id = rc.ride_id
  WHERE rc.id = ride_chat_reactions.message_id
  AND (r.passenger_id = public.get_current_profile_id() OR r.driver_id = public.get_current_profile_id())));

DROP POLICY IF EXISTS "Users can add ride chat reactions" ON public.ride_chat_reactions;
CREATE POLICY "Users can add ride chat reactions"
ON public.ride_chat_reactions FOR INSERT TO authenticated
WITH CHECK (
  user_id = public.get_current_profile_id()
  AND EXISTS (SELECT 1 FROM ride_chat rc JOIN rides r ON r.id = rc.ride_id
    WHERE rc.id = ride_chat_reactions.message_id
    AND (r.passenger_id = public.get_current_profile_id() OR r.driver_id = public.get_current_profile_id()))
);

DROP POLICY IF EXISTS "Users can remove their own ride chat reactions" ON public.ride_chat_reactions;
CREATE POLICY "Users can remove their own ride chat reactions"
ON public.ride_chat_reactions FOR DELETE TO authenticated
USING (user_id = public.get_current_profile_id());
