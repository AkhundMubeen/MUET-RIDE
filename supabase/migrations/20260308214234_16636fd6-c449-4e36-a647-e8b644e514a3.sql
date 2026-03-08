-- Drop the old restrictive SELECT policy that was blocking other users' profiles
DROP POLICY IF EXISTS "Users can only see their own profile" ON public.profiles;