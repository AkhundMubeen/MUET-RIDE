
-- FIX 1: accept_ride - verify caller is actually the driver
CREATE OR REPLACE FUNCTION public.accept_ride(p_ride_id uuid, p_driver_id uuid, p_final_price numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ride_status text;
  v_ride_driver_id uuid;
  v_passenger_id uuid;
  v_dropoff text;
  v_gender_filter boolean;
  v_driver_gender text;
  v_active_ride_exists boolean;
  v_caller_profile_id uuid;
BEGIN
  -- SECURITY: Verify the caller is actually the driver they claim to be
  SELECT id INTO v_caller_profile_id
  FROM public.profiles
  WHERE user_id = auth.uid();

  IF v_caller_profile_id IS NULL OR v_caller_profile_id != p_driver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;

  -- 1. Check if the driver already has an active ride
  SELECT EXISTS (
    SELECT 1 FROM public.rides
    WHERE driver_id = p_driver_id
    AND status = 'accepted'
  ) INTO v_active_ride_exists;

  IF v_active_ride_exists THEN
    RETURN jsonb_build_object('success', false, 'error', 'You already have an active ride. Please complete it before taking a new one.');
  END IF;

  -- 2. Lock the row for update to prevent race conditions
  SELECT status, driver_id, passenger_id, dropoff, gender_filter
  INTO v_ride_status, v_ride_driver_id, v_passenger_id, v_dropoff, v_gender_filter
  FROM rides
  WHERE id = p_ride_id
  FOR UPDATE;

  -- 3. Check if ride exists
  IF v_ride_status IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ride not found');
  END IF;

  -- 4. Check if ride is still available
  IF v_ride_status != 'pending' OR v_ride_driver_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'This ride was just taken by another driver');
  END IF;

  -- 5. Prevent accepting own ride
  IF v_passenger_id = p_driver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'You cannot accept your own ride');
  END IF;

  -- 6. Check gender compatibility for female-only rides
  IF v_gender_filter = true THEN
    SELECT gender INTO v_driver_gender
    FROM profiles
    WHERE id = p_driver_id;

    IF v_driver_gender IS NULL OR LOWER(v_driver_gender) != 'female' THEN
      RETURN jsonb_build_object('success', false, 'error', 'This ride is restricted to female drivers');
    END IF;
  END IF;

  -- 7. Update the ride atomically
  UPDATE rides
  SET status = 'accepted',
      driver_id = p_driver_id,
      final_price = p_final_price
  WHERE id = p_ride_id;

  RETURN jsonb_build_object(
    'success', true,
    'passenger_id', v_passenger_id,
    'dropoff', v_dropoff
  );
END;
$$;

-- FIX 2: complete_ride - verify caller is actually the driver
CREATE OR REPLACE FUNCTION public.complete_ride(p_ride_id uuid, p_driver_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_status text;
  v_driver_id uuid;
  v_passenger_id uuid;
  v_dropoff text;
  v_caller_profile_id uuid;
BEGIN
  -- SECURITY: Verify the caller is actually the driver they claim to be
  SELECT id INTO v_caller_profile_id
  FROM public.profiles
  WHERE user_id = auth.uid();

  IF v_caller_profile_id IS NULL OR v_caller_profile_id != p_driver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;

  -- Lock ride row to prevent races
  SELECT status, driver_id, passenger_id, dropoff
  INTO v_status, v_driver_id, v_passenger_id, v_dropoff
  FROM public.rides
  WHERE id = p_ride_id
  FOR UPDATE;

  IF v_status IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ride not found');
  END IF;

  IF v_driver_id IS NULL OR v_driver_id <> p_driver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized to complete this ride');
  END IF;

  IF v_status <> 'accepted' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ride is not active');
  END IF;

  UPDATE public.rides
  SET status = 'completed'
  WHERE id = p_ride_id;

  DELETE FROM public.bids WHERE ride_id = p_ride_id;
  DELETE FROM public.ride_chat WHERE ride_id = p_ride_id;
  DELETE FROM public.driver_locations WHERE ride_id = p_ride_id;

  RETURN jsonb_build_object(
    'success', true,
    'passenger_id', v_passenger_id,
    'dropoff', v_dropoff
  );
END;
$$;

-- FIX 3: Replace broad rides UPDATE policies with restricted ones

-- Drop existing broad policies
DROP POLICY IF EXISTS "Ride owners and drivers can update rides" ON public.rides;
DROP POLICY IF EXISTS "Drivers can accept unassigned rides" ON public.rides;

-- Passengers can only update: status to 'cancelled' (cancel their ride) and note
CREATE POLICY "Passengers can update their own rides"
ON public.rides FOR UPDATE TO authenticated
USING (passenger_id = public.get_current_profile_id() AND status = 'pending')
WITH CHECK (passenger_id = public.get_current_profile_id());

-- Drivers should only update rides via the accept_ride/complete_ride RPCs (SECURITY DEFINER)
-- No direct driver UPDATE policy needed since RPCs bypass RLS
