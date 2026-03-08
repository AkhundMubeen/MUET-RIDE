-- FIX 1: Replace permissive negotiate policy with a secure RPC
DROP POLICY IF EXISTS "Drivers can negotiate unassigned rides" ON public.rides;

-- Create secure negotiate_ride RPC
CREATE OR REPLACE FUNCTION public.negotiate_ride(p_ride_id uuid, p_driver_id uuid, p_counter_price numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller_profile_id uuid;
  v_is_driver boolean;
  v_ride_status text;
  v_ride_driver_id uuid;
  v_ride_passenger_id uuid;
BEGIN
  -- Verify caller identity
  SELECT id, is_driver_mode INTO v_caller_profile_id, v_is_driver
  FROM public.profiles
  WHERE user_id = auth.uid();

  IF v_caller_profile_id IS NULL OR v_caller_profile_id != p_driver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;

  IF v_is_driver IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'error', 'Must be in driver mode');
  END IF;

  -- Check ride eligibility
  SELECT status, driver_id, passenger_id INTO v_ride_status, v_ride_driver_id, v_ride_passenger_id
  FROM public.rides
  WHERE id = p_ride_id
  FOR UPDATE;

  IF v_ride_status IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ride not found');
  END IF;

  IF v_ride_status NOT IN ('pending', 'negotiating') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ride is not available for negotiation');
  END IF;

  IF v_ride_driver_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ride already has a driver');
  END IF;

  -- Prevent driver from bidding on own ride
  IF v_ride_passenger_id = p_driver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot bid on your own ride');
  END IF;

  -- Delete any existing pending bid from this driver
  DELETE FROM public.bids
  WHERE ride_id = p_ride_id AND driver_id = p_driver_id AND status = 'pending';

  -- Insert new bid
  INSERT INTO public.bids (ride_id, driver_id, counter_price, status)
  VALUES (p_ride_id, p_driver_id, p_counter_price, 'pending');

  -- Update ride status to negotiating (only status, nothing else)
  UPDATE public.rides SET status = 'negotiating' WHERE id = p_ride_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- FIX 2: Remove the overly broad chat sender profiles policy that exposes phone numbers
DROP POLICY IF EXISTS "Users can view chat sender profiles" ON public.profiles;

-- The chat_sender_profiles view (security_invoker=true) only needs the existing
-- restrictive policies. For chat display, users query the VIEW which only exposes
-- id, full_name, department — no phone. But we need a policy that allows
-- reading just enough for the view to work.
-- Use a SECURITY DEFINER function to check chat participation without exposing profiles directly.
CREATE OR REPLACE FUNCTION public.is_chat_participant(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.global_messages WHERE user_id = p_profile_id
    UNION ALL
    SELECT 1 FROM public.ride_chat WHERE sender_id = p_profile_id
  );
$$;

CREATE POLICY "Users can view chat participant profiles limited"
ON public.profiles FOR SELECT TO authenticated
USING (public.is_chat_participant(id));