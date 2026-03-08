-- Drop the policy that exposes full profiles to all chat participants
DROP POLICY IF EXISTS "Users can view chat participant profiles limited" ON public.profiles;

-- Drop the helper function since it's no longer needed for the policy
DROP FUNCTION IF EXISTS public.is_chat_participant(uuid);

-- Recreate the view as a standard view (security_invoker = off by default)
-- This allows the view to query the profiles table bypassing RLS,
-- but since the view only exposes safe columns (id, full_name, department),
-- it's secure for any authenticated user to query it.
CREATE OR REPLACE VIEW public.chat_sender_profiles AS
SELECT id, full_name, department
FROM public.profiles;

-- Ensure it's not a security invoker view
ALTER VIEW public.chat_sender_profiles SET (security_invoker = off);

-- Secure the view: revoke public access and grant to authenticated users only
REVOKE ALL ON public.chat_sender_profiles FROM PUBLIC;
REVOKE ALL ON public.chat_sender_profiles FROM anon;
GRANT SELECT ON public.chat_sender_profiles TO authenticated;
