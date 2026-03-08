-- Create driver_locations table for real-time tracking
CREATE TABLE public.driver_locations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  latitude NUMERIC NOT NULL,
  longitude NUMERIC NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(ride_id) -- One location per ride
);

-- Enable Row Level Security
ALTER TABLE public.driver_locations ENABLE ROW LEVEL SECURITY;

-- Policy: Drivers can insert/update their own location for their accepted rides
CREATE POLICY "Drivers can manage their location" 
ON public.driver_locations 
FOR ALL 
USING (driver_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
WITH CHECK (driver_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()));

-- Policy: Passengers can view driver location for their rides
CREATE POLICY "Passengers can view driver location for their rides" 
ON public.driver_locations 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM rides r 
    WHERE r.id = driver_locations.ride_id 
    AND r.passenger_id IN (SELECT id FROM profiles WHERE user_id = auth.uid())
  )
);

-- Create trigger for automatic timestamp updates
CREATE TRIGGER update_driver_locations_updated_at
BEFORE UPDATE ON public.driver_locations
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime for driver_locations table
ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_locations;