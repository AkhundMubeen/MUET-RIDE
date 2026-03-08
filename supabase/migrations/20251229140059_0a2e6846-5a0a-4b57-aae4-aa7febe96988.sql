-- Add is_driver_mode and last_seen columns to profiles table
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS is_driver_mode boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS last_seen timestamp with time zone DEFAULT now();

-- Create an index for efficient querying of active users
CREATE INDEX IF NOT EXISTS idx_profiles_driver_mode_last_seen 
ON public.profiles (is_driver_mode, last_seen);