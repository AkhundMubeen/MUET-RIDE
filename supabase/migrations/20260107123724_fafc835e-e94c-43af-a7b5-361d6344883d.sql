-- ========================================
-- SECURITY FIX: Comprehensive Security Hardening
-- ========================================

-- 1. FIX: bids_table_exposure - Restrict bids visibility to relevant users only
DROP POLICY IF EXISTS "Authenticated users can view bids" ON public.bids;

CREATE POLICY "Users can view relevant bids"
ON public.bids FOR SELECT
TO authenticated
USING (
  -- Own bids as driver
  driver_id IN (SELECT id FROM public.profiles WHERE user_id = auth.uid())
  OR
  -- Bids on rides I created as passenger
  ride_id IN (
    SELECT id FROM public.rides 
    WHERE passenger_id IN (SELECT id FROM public.profiles WHERE user_id = auth.uid())
  )
);

-- 2. FIX: gender_filter_bypass - Update accept_ride RPC to validate gender filter server-side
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
BEGIN
  -- Lock the row for update to prevent race conditions
  SELECT status, driver_id, passenger_id, dropoff, gender_filter
  INTO v_ride_status, v_ride_driver_id, v_passenger_id, v_dropoff, v_gender_filter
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
  
  -- NEW: Check gender compatibility for female-only rides
  IF v_gender_filter = true THEN
    SELECT gender INTO v_driver_gender
    FROM profiles
    WHERE id = p_driver_id;
    
    IF v_driver_gender IS NULL OR LOWER(v_driver_gender) != 'female' THEN
      RETURN jsonb_build_object('success', false, 'error', 'This ride is restricted to female drivers');
    END IF;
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

-- 3. FIX: numeric_input_validation - Add CHECK constraints for prices
-- Note: Using validation triggers instead of CHECK constraints for better flexibility

-- Create validation function for rides
CREATE OR REPLACE FUNCTION public.validate_ride_prices()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  -- Validate offered_price
  IF NEW.offered_price IS NOT NULL AND (NEW.offered_price <= 0 OR NEW.offered_price > 10000) THEN
    RAISE EXCEPTION 'offered_price must be between 1 and 10000';
  END IF;
  
  -- Validate final_price
  IF NEW.final_price IS NOT NULL AND (NEW.final_price <= 0 OR NEW.final_price > 10000) THEN
    RAISE EXCEPTION 'final_price must be between 1 and 10000';
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create validation trigger for rides
DROP TRIGGER IF EXISTS validate_ride_prices_trigger ON public.rides;
CREATE TRIGGER validate_ride_prices_trigger
BEFORE INSERT OR UPDATE ON public.rides
FOR EACH ROW
EXECUTE FUNCTION public.validate_ride_prices();

-- Create validation function for bids
CREATE OR REPLACE FUNCTION public.validate_bid_price()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.counter_price IS NOT NULL AND (NEW.counter_price <= 0 OR NEW.counter_price > 10000) THEN
    RAISE EXCEPTION 'counter_price must be between 1 and 10000';
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create validation trigger for bids
DROP TRIGGER IF EXISTS validate_bid_price_trigger ON public.bids;
CREATE TRIGGER validate_bid_price_trigger
BEFORE INSERT OR UPDATE ON public.bids
FOR EACH ROW
EXECUTE FUNCTION public.validate_bid_price();

-- 4. FIX: handle_new_user_definer - Add validation to handle_new_user trigger
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_full_name text;
  v_phone text;
BEGIN
  -- Extract and validate full_name
  v_full_name := COALESCE(NEW.raw_user_meta_data ->> 'full_name', '');
  IF v_full_name = '' OR LENGTH(v_full_name) < 2 OR LENGTH(v_full_name) > 100 THEN
    RAISE EXCEPTION 'Invalid full name provided';
  END IF;
  
  -- Extract and validate phone
  v_phone := COALESCE(NEW.raw_user_meta_data ->> 'phone', '');
  IF v_phone = '' THEN
    RAISE EXCEPTION 'Phone number is required';
  END IF;
  
  -- Validate phone format (Pakistani mobile format)
  IF NOT v_phone ~ '^03[0-9]{2}-?[0-9]{7}$' THEN
    RAISE EXCEPTION 'Invalid phone format';
  END IF;
  
  INSERT INTO public.profiles (user_id, full_name, phone, department, gender)
  VALUES (
    NEW.id,
    v_full_name,
    v_phone,
    NEW.raw_user_meta_data ->> 'department',
    NEW.raw_user_meta_data ->> 'gender'
  );
  RETURN NEW;
END;
$$;

-- 5. FIX: missing_delete_policies - Add explicit DELETE policies
-- Profiles: No user deletion allowed
CREATE POLICY "No profile deletions allowed" 
ON public.profiles FOR DELETE 
TO authenticated
USING (false);

-- Rides: No deletion (completed/cancelled rides stay for history)
CREATE POLICY "No ride deletions allowed" 
ON public.rides FOR DELETE 
TO authenticated
USING (false);