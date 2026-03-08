-- Create ride_chat_reactions table for reactions on ride chat messages
CREATE TABLE public.ride_chat_reactions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  message_id UUID NOT NULL REFERENCES public.ride_chat(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id, emoji)
);

-- Enable RLS
ALTER TABLE public.ride_chat_reactions ENABLE ROW LEVEL SECURITY;

-- Users can view reactions for their ride chats
CREATE POLICY "Users can view ride chat reactions"
ON public.ride_chat_reactions
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM ride_chat rc
    JOIN rides r ON r.id = rc.ride_id
    WHERE rc.id = ride_chat_reactions.message_id
    AND (
      r.passenger_id IN (SELECT p.id FROM profiles p WHERE p.user_id = auth.uid())
      OR r.driver_id IN (SELECT p.id FROM profiles p WHERE p.user_id = auth.uid())
    )
  )
);

-- Users can add reactions to their ride chat messages
CREATE POLICY "Users can add ride chat reactions"
ON public.ride_chat_reactions
FOR INSERT
WITH CHECK (
  user_id IN (SELECT p.id FROM profiles p WHERE p.user_id = auth.uid())
  AND EXISTS (
    SELECT 1 FROM ride_chat rc
    JOIN rides r ON r.id = rc.ride_id
    WHERE rc.id = ride_chat_reactions.message_id
    AND (
      r.passenger_id IN (SELECT p.id FROM profiles p WHERE p.user_id = auth.uid())
      OR r.driver_id IN (SELECT p.id FROM profiles p WHERE p.user_id = auth.uid())
    )
  )
);

-- Users can remove their own reactions
CREATE POLICY "Users can remove their own ride chat reactions"
ON public.ride_chat_reactions
FOR DELETE
USING (user_id IN (SELECT p.id FROM profiles p WHERE p.user_id = auth.uid()));

-- Enable realtime for ride_chat_reactions
ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_chat_reactions;