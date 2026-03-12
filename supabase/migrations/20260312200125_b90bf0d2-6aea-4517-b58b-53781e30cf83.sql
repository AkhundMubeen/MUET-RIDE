
CREATE OR REPLACE FUNCTION public.accept_ride(p_ride_id uuid, p_driver_id uuid, p_final_price numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ride_status text;
  v_ride_driver_id uuid;
  v_passenger_id uuid;
  v_dropoff text;
  v_gender_filter boolean;
  v_driver_gender text;
  v_active_ride_exists boolean;
BEGIN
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
  
  -- 4. Check if ride is still available (allow both pending and negotiating)
  IF v_ride_status NOT IN ('pending', 'negotiating') OR v_ride_driver_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'This ride was just taken by another driver');
  END IF;
  
  -- 5. Prevent self-acceptance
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

  -- 8. Clean up other pending bids for this ride
  DELETE FROM public.bids WHERE ride_id = p_ride_id AND driver_id != p_driver_id;
  
  RETURN jsonb_build_object(
    'success', true, 
    'passenger_id', v_passenger_id,
    'dropoff', v_dropoff
  );
END;
$$;
