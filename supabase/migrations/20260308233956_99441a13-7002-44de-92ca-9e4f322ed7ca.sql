-- The view was flagged as SECURITY DEFINER because an earlier migration set it.
-- Re-create it explicitly as SECURITY INVOKER so it runs as the querying user.
-- Since profiles RLS is applied, but we WANT the view to expose limited columns
-- to authenticated users safely, we use a SECURITY DEFINER function instead.

-- Drop existing view
DROP VIEW IF EXISTS public.chat_sender_profiles;

-- Create a SECURITY DEFINER function that safely returns only safe profile columns
CREATE OR REPLACE FUNCTION public.get_chat_sender_profile(p_profile_id uuid)
RETURNS TABLE(id uuid, full_name text, department text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.department
  FROM public.profiles p
  WHERE p.id = p_profile_id;
$$;

-- Recreate the view as SECURITY INVOKER (safe default)
CREATE VIEW public.chat_sender_profiles
WITH (security_invoker = true)
AS
SELECT id, full_name, department
FROM public.profiles;

-- Grant select only to authenticated users
REVOKE ALL ON public.chat_sender_profiles FROM PUBLIC;
REVOKE ALL ON public.chat_sender_profiles FROM anon;
GRANT SELECT ON public.chat_sender_profiles TO authenticated;
