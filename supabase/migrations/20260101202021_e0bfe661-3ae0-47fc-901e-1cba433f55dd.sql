-- Create a function for atomic ride acceptance that prevents race conditions
CREATE OR REPLACE FUNCTION public.accept_ride(
  p_ride_id uuid,
  p_driver_id uuid,
  p_final_price numeric
)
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
BEGIN
  -- Lock the row for update to prevent race conditions
  SELECT status, driver_id, passenger_id, dropoff
  INTO v_ride_status, v_ride_driver_id, v_passenger_id, v_dropoff
  FROM rides
  WHERE id = p_ride_id
  FOR UPDATE;
  
  -- Check if ride exists
  IF v_ride_status IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ride not found');
  END IF;
  
  -- Check if ride is still available
  IF v_ride_status != 'pending' OR v_ride_driver_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'This ride was just taken by another driver');
  END IF;
  
  -- Update the ride atomically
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