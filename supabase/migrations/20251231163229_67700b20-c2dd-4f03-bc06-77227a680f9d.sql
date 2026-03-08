-- Enable REPLICA IDENTITY FULL for bids table to capture deleted row data in realtime events
ALTER TABLE public.bids REPLICA IDENTITY FULL;