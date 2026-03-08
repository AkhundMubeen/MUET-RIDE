-- Create global_messages table
CREATE TABLE public.global_messages (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.global_messages ENABLE ROW LEVEL SECURITY;

-- Create policies for authenticated users
CREATE POLICY "Authenticated users can view all messages"
ON public.global_messages
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Authenticated users can insert messages"
ON public.global_messages
FOR INSERT
TO authenticated
WITH CHECK (user_id IN (
  SELECT id FROM public.profiles WHERE user_id = auth.uid()
));

CREATE POLICY "Authenticated users can delete old messages"
ON public.global_messages
FOR DELETE
TO authenticated
USING (created_at < NOW() - INTERVAL '15 days');

-- Create index for faster queries
CREATE INDEX idx_global_messages_created_at ON public.global_messages(created_at DESC);

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.global_messages;