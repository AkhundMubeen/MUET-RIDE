-- Create locations table
CREATE TABLE public.locations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('campus', 'city')),
  latitude NUMERIC NOT NULL,
  longitude NUMERIC NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

-- Allow everyone to read locations (public reference data)
CREATE POLICY "Anyone can view locations"
ON public.locations
FOR SELECT
USING (true);

-- Enable realtime for locations
ALTER PUBLICATION supabase_realtime ADD TABLE public.locations;

-- Insert CAMPUS SPOTS (type = 'campus')
INSERT INTO public.locations (name, type, latitude, longitude) VALUES
('Muet-Main Gate', 'campus', 25.4024, 68.2618),
('Muet-(CL)', 'campus', 25.4045, 68.2601),
('Muet-(CC)', 'campus', 25.4025, 68.2620),
('Admin Block', 'campus', 25.4030, 68.2615),
('Girls Hostel', 'campus', 25.4050, 68.2590),
('Boys Hostel', 'campus', 25.4080, 68.2580),
('Software Dept', 'campus', 25.4011, 68.2635),
('Electronics Dept', 'campus', 25.4020, 68.2632),
('Civil Dept', 'campus', 25.4005, 68.2645),
('Mechanical Dept', 'campus', 25.4000, 68.2650),
('Chemical Dept', 'campus', 25.4055, 68.2630),
('Biomedical Dept', 'campus', 25.4010, 68.2625),
('Metallurgy Dept', 'campus', 25.4060, 68.2635),
('Architecture Dept', 'campus', 25.3995, 68.2640),
('Computer Systems Dept', 'campus', 25.4013, 68.2638),
('Mechatronics Dept', 'campus', 25.4008, 68.2655),
('CELL / English Dept', 'campus', 25.4022, 68.2612),
('Electrical Dept', 'campus', 25.4018, 68.2628),
('Telecom Dept', 'campus', 25.4015, 68.2630),
('USPCAS-W (Water Center)', 'campus', 25.4070, 68.2620),
('STC (Student Teacher Ctr)', 'campus', 25.4035, 68.2610);

-- Insert CITY SPOTS (type = 'city')
INSERT INTO public.locations (name, type, latitude, longitude) VALUES
('Gulistan-e-Sajjad', 'city', 25.4120, 68.3285),
('Citizen Colony', 'city', 25.3780, 68.3750),
('Jamshoro Phatak', 'city', 25.4220, 68.2780),
('Hyderabad City', 'city', 25.3960, 68.3720),
('Auto Bahn Road', 'city', 25.3755, 68.3510),
('Latifabad', 'city', 25.3680, 68.3685),
('Qasimabad', 'city', 25.3920, 68.3355),
('Naseem Nagar', 'city', 25.3965, 68.3412),
('Wadhu Wah Road', 'city', 25.3940, 68.3390),
('Wadhu Wah Gate', 'city', 25.3905, 68.3380),
('Kotri', 'city', 25.3580, 68.3100),
('Hala Naka', 'city', 25.4210, 68.3620),
('City Gate', 'city', 25.3980, 68.3650),
('Giddu Chowk', 'city', 25.3820, 68.3480),
('Qasim Chowk', 'city', 25.3855, 68.3460),
('Aga Khan Hospital', 'city', 25.3910, 68.3360),
('Rajputana Hospital', 'city', 25.3950, 68.3400),
('Abdullah Mall', 'city', 25.3725, 68.3540);