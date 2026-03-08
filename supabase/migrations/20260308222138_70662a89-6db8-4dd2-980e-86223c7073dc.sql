-- CRITICAL FIX 1: Enable RLS on rides table (policies already exist but are ignored!)
ALTER TABLE public.rides ENABLE ROW LEVEL SECURITY;

-- FIX 2: Fix mutable search_path on functions
CREATE OR REPLACE FUNCTION public.check_driver_availability_for_bidding()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.rides
        WHERE driver_id = NEW.driver_id
        AND status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'You cannot counter-offer while you have an active ride. Please complete your current ride first.';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_single_active_ride()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.status = 'accepted' AND NEW.driver_id IS NOT NULL THEN
        IF EXISTS (
            SELECT 1 FROM public.rides
            WHERE driver_id = NEW.driver_id
            AND status = 'accepted'
            AND id != NEW.id
        ) THEN
            RAISE EXCEPTION 'Driver already has an active ride and cannot accept another.';
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;

-- FIX 3: Fix global_messages delete policy to require ownership
DROP POLICY IF EXISTS "Authenticated users can delete old messages" ON public.global_messages;
CREATE POLICY "Authenticated users can delete their own old messages"
  ON public.global_messages
  FOR DELETE
  TO authenticated
  USING (
    (created_at < (now() - '15 days'::interval))
    AND (user_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
  );

-- FIX 4: Restrict message_reactions SELECT to authenticated users only
DROP POLICY IF EXISTS "Users can view reactions" ON public.message_reactions;
CREATE POLICY "Authenticated users can view reactions"
  ON public.message_reactions
  FOR SELECT
  TO authenticated
  USING (true);