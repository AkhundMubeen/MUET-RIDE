-- Add new columns for rate limiting and blocking
ALTER TABLE public.email_otps 
ADD COLUMN IF NOT EXISTS request_count integer NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS blocked_until timestamp with time zone;

-- Add comment for clarity
COMMENT ON COLUMN public.email_otps.attempts IS 'Failed verification attempts (max 3)';
COMMENT ON COLUMN public.email_otps.request_count IS 'Number of OTP requests in current window';
COMMENT ON COLUMN public.email_otps.blocked_until IS 'Timestamp until which new OTP requests are blocked';