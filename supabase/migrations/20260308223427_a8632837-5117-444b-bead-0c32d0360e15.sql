
-- Fix: Replace broad "message sender profiles" policy with a restricted view
-- This prevents phone numbers from being exposed to all chat users

-- Drop the overly broad policy that exposes full profile rows
DROP POLICY IF EXISTS "Users can view message sender profiles" ON public.profiles;

-- Create a security definer view that only exposes safe columns for chat
CREATE OR REPLACE VIEW public.chat_sender_profiles
WITH (security_invoker = false)
AS
SELECT p.id, p.full_name, p.department
FROM public.profiles p
WHERE p.id IN (SELECT DISTINCT gm.user_id FROM public.global_messages gm);

-- Grant access to authenticated users
GRANT SELECT ON public.chat_sender_profiles TO authenticated;
