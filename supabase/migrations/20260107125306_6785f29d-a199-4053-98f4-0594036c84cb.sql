-- Add RLS policies for email_otps table
-- This table stores OTP verification codes and should be accessed via edge functions only
-- No direct user access should be allowed

-- Policy: No direct SELECT access (OTPs are verified via edge functions with service role)
CREATE POLICY "No direct OTP access"
ON public.email_otps
FOR SELECT
TO authenticated
USING (false);

-- Policy: No direct INSERT access (OTPs are created via edge functions with service role)
CREATE POLICY "No direct OTP insert"
ON public.email_otps
FOR INSERT
TO authenticated
WITH CHECK (false);

-- Policy: No direct UPDATE access (OTPs are updated via edge functions with service role)
CREATE POLICY "No direct OTP update"
ON public.email_otps
FOR UPDATE
TO authenticated
USING (false);

-- Policy: No direct DELETE access (OTPs are deleted via edge functions with service role)
CREATE POLICY "No direct OTP delete"
ON public.email_otps
FOR DELETE
TO authenticated
USING (false);