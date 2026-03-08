-- Recreate the view as a standard view (security definer/invoker = false)
-- This allows the view to bypass RLS on the profiles table, which is necessary
-- because users need to see names of people in the global chat who they don't have active rides with.
-- It's safe because it only exposes id, full_name, and department.

DROP VIEW IF EXISTS public.chat_sender_profiles;

CREATE VIEW public.chat_sender_profiles AS
SELECT id, full_name, department
FROM public.profiles;

ALTER VIEW public.chat_sender_profiles SET (security_invoker = false);

REVOKE ALL ON public.chat_sender_profiles FROM PUBLIC;
REVOKE ALL ON public.chat_sender_profiles FROM anon;
GRANT SELECT ON public.chat_sender_profiles TO authenticated;