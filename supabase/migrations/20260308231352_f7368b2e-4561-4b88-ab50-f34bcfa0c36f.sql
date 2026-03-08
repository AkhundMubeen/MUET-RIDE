-- Fix 1: Change chat_sender_profiles view to security invoker (fixes linter warning)
-- First, add a policy so authenticated users can see chat sender profiles
CREATE POLICY "Users can view chat sender profiles"
ON public.profiles FOR SELECT TO authenticated
USING (
  id IN (
    SELECT DISTINCT user_id FROM public.global_messages
    UNION
    SELECT DISTINCT sender_id FROM public.ride_chat
  )
);

-- Recreate view with security_invoker = true
CREATE OR REPLACE VIEW public.chat_sender_profiles
WITH (security_invoker = true)
AS
SELECT p.id, p.full_name, p.department
FROM public.profiles p
WHERE p.id IN (SELECT DISTINCT gm.user_id FROM public.global_messages gm);

GRANT SELECT ON public.chat_sender_profiles TO authenticated;