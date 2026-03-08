-- Store short-lived email OTPs for signup verification
CREATE TABLE IF NOT EXISTS public.email_otps (
  email TEXT PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.email_otps ENABLE ROW LEVEL SECURITY;

-- No RLS policies on purpose: clients should not be able to read/write OTPs.

-- Keep updated_at fresh
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'update_email_otps_updated_at'
  ) THEN
    CREATE TRIGGER update_email_otps_updated_at
    BEFORE UPDATE ON public.email_otps
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END$$;

CREATE INDEX IF NOT EXISTS idx_email_otps_expires_at ON public.email_otps (expires_at);