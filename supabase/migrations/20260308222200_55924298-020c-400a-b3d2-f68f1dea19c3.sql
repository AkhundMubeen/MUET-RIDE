-- Fix the last function with mutable search_path: handle_new_user
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_full_name text;
  v_phone text;
BEGIN
  v_full_name := NULLIF(NEW.raw_user_meta_data ->> 'full_name', '');
  v_phone := NULLIF(NEW.raw_user_meta_data ->> 'phone', '');

  INSERT INTO public.profiles (user_id, full_name, phone, department, gender)
  VALUES (
    NEW.id,
    v_full_name,
    v_phone,
    NEW.raw_user_meta_data ->> 'department',
    NEW.raw_user_meta_data ->> 'gender'
  );

  RETURN NEW;
END;
$function$;