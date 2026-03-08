-- Add an atomic, security-definer RPC for completing rides + performing cleanup (The Purge)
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
BEGIN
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

  -- The Purge: remove per-ride ephemeral data immediately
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