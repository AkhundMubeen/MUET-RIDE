-- Add columns to track when each field was last updated
ALTER TABLE public.profiles
ADD COLUMN full_name_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
ADD COLUMN gender_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
ADD COLUMN department_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
ADD COLUMN phone_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;