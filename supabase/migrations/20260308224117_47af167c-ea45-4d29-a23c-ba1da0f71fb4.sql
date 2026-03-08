
-- Create a security definer function to get active users (only safe fields)
CREATE OR REPLACE FUNCTION public.get_active_users(p_is_driver boolean, p_since timestamptz)
RETURNS TABLE(id uuid, full_name text, department text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.department
  FROM public.profiles p
  WHERE p.is_driver_mode = p_is_driver
    AND p.last_seen >= p_since
  ORDER BY p.last_seen DESC;
$$;
