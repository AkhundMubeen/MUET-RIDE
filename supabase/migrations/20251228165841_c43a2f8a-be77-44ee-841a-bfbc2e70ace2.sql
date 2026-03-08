-- Add vehicle_type and note columns to rides table
ALTER TABLE public.rides 
ADD COLUMN vehicle_type text DEFAULT 'bike',
ADD COLUMN note text;