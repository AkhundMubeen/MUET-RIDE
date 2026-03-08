-- Create ride_chat table for 1-on-1 messaging during active rides
CREATE TABLE public.ride_chat (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.ride_chat ENABLE ROW LEVEL SECURITY;

-- Create index for faster queries by ride_id
CREATE INDEX idx_ride_chat_ride_id ON public.ride_chat(ride_id);

-- RLS Policy: Users can only view messages for rides they are part of (as passenger or driver)
CREATE POLICY "Users can view chat for their rides"
ON public.ride_chat
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.rides r
    WHERE r.id = ride_chat.ride_id
    AND (
      r.passenger_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
      OR r.driver_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
    )
  )
);

-- RLS Policy: Users can insert messages for rides they are part of
CREATE POLICY "Users can send chat messages for their rides"
ON public.ride_chat
FOR INSERT
WITH CHECK (
  sender_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.rides r
    WHERE r.id = ride_chat.ride_id
    AND r.status = 'accepted'
    AND (
      r.passenger_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
      OR r.driver_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
    )
  )
);

-- RLS Policy: Users can delete their own messages
CREATE POLICY "Users can delete their own messages"
ON public.ride_chat
FOR DELETE
USING (
  sender_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
);

-- Enable realtime for ride_chat table
ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_chat;