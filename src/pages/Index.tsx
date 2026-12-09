import { lazy, Suspense, useRef, useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import SplashScreen from "@/components/SplashScreen";
import AppHeader from "@/components/AppHeader";
import BottomSheet from "@/components/BottomSheet";


import AuthForm from "@/components/AuthForm";

import { usePresenceHeartbeat } from "@/hooks/usePresenceHeartbeat";
import { useBidExpiryNotifications } from "@/hooks/useBidExpiryNotifications";
import { useBidAcceptedNotifications } from "@/hooks/useBidAcceptedNotifications";
import { CampusMapPreview, MapBoundary } from "@/components/CampusMapPreview";
import { useLocations, type DisplayLocation } from "@/hooks/useLocations";
import { useToast } from "@/hooks/use-toast";
import type { User } from "@supabase/supabase-js";

const PassengerRideView = lazy(() => import("@/components/PassengerRideView"));
const DriverFeed = lazy(() => import("@/components/DriverFeed"));
const LiveMap = lazy(() => import("@/components/LiveMap"));

const NO_LOCATIONS: DisplayLocation[] = [];

interface ActiveRideMapState {
  driverLocation: { latitude: number; longitude: number } | null;
  pickupCoords: { latitude: number; longitude: number } | null;
  dropoffCoords: { latitude: number; longitude: number } | null;
  showDriverToPickup: boolean;
  showPickupToDropoff: boolean;
}

const Index = () => {
  const { toast } = useToast();
  const [showSplash, setShowSplash] = useState(() => {
    return !sessionStorage.getItem('splashShown');
  });
  const [user, setUser] = useState<User | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [userGender, setUserGender] = useState<string | null>(null);
  const [isDriverMode, setIsDriverMode] = useState(false);
  const changingMode = useRef(false);
  const [profileError, setProfileError] = useState(false);
  const [loading, setLoading] = useState(true);

  // Map interaction state
  const [rideType, setRideType] = useState<"campus" | "city">("campus");
  const [focusedField, setFocusedField] = useState<"pickup" | "dropoff" | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [selectedPickup, setSelectedPickup] = useState<string>("");
  const [selectedDropoff, setSelectedDropoff] = useState<string>("");

  // Active ride map state (for live tracking)
  const [activeRideMapState, setActiveRideMapState] = useState<ActiveRideMapState>({
    driverLocation: null,
    pickupCoords: null,
    dropoffCoords: null,
    showDriverToPickup: false,
    showPickupToDropoff: false,
  });

  // Get locations based on current ride type
  const { locations } = useLocations(rideType, !!user);

  // Handle location selection from map
  const handleLocationSelect = useCallback((locationName: string) => {
    if (focusedField) {
      setSelectedLocation(locationName);
      // Clear after a short delay to allow the form to pick it up
      setTimeout(() => setSelectedLocation(null), 100);
    }
  }, [focusedField]);

  // Handle ride type change from PassengerRideView
  const handleRideTypeChange = useCallback((type: "campus" | "city") => {
    setRideType(type);
    // Clear selections when tab changes
    setSelectedPickup("");
    setSelectedDropoff("");
  }, []);

  // Handle selected locations change from PassengerRideView
  const handleSelectedLocationsChange = useCallback((pickup: string, dropoff: string) => {
    setSelectedPickup(pickup);
    setSelectedDropoff(dropoff);
  }, []);

  // Handle focus change from PassengerRideView
  const handleFocusChange = useCallback((field: "pickup" | "dropoff" | null) => {
    setFocusedField(field);
  }, []);

  // Handle active ride map state update (from child components)
  const handleActiveRideMapStateChange = useCallback((state: ActiveRideMapState) => {
    setActiveRideMapState(state);
  }, []);

  const handleModeChange = async (next: boolean) => {
    if (!profileId || changingMode.current) return;
    changingMode.current = true;
    try {
      const {data, error} = await supabase.rpc("switch_ride_mode", { p_driver: next });
      if (error) throw error;
      if (!data) {
        toast({title: "Cannot switch modes", description: next
          ? "Finish or cancel your current ride request first."
          : "Finish your active ride or wait for your pending offer to expire.", variant:"destructive"});
        return;
      }
      setIsDriverMode(next);
    } catch {
      toast({title:"Could not change mode",description:"Check your connection and try again.",variant:"destructive"});
    } finally {
      changingMode.current = false;
    }
  };

  useEffect(() => {
    // INITIAL_SESSION also covers a reload. Don't fetch the profile again on token refresh.
    const {data: {subscription}} = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  const userId = user?.id;
  useEffect(() => {
    setProfileId(null);
    setProfileError(false);
    setIsDriverMode(false);
    setUserGender(null);
    setSelectedPickup("");
    setSelectedDropoff("");
    setActiveRideMapState({ driverLocation:null, pickupCoords:null, dropoffCoords:null,
      showDriverToPickup:false, showPickupToDropoff:false });
    if (!userId) return;
    const request = new AbortController();
    supabase.from("profiles").select("id, gender, is_driver_mode").eq("user_id", userId)
      .abortSignal(request.signal).maybeSingle().then(({data, error}) => {
        if (request.signal.aborted) return;
        if (error || !data) {
          setProfileError(true);
          return;
        }
        setIsDriverMode(data.is_driver_mode === true);
        setProfileId(data.id);
        setUserGender(data.gender);
      });
    return () => request.abort();
  }, [userId]);

  const finishSplash = useCallback(() => {
    sessionStorage.setItem("splashShown", "true");
    setShowSplash(false);
  }, []);

  // Update presence heartbeat every 60 seconds
  usePresenceHeartbeat(profileId);

  // Always listen for bid-expiry delete events for the current user's profile
  useBidExpiryNotifications(profileId);

  // Listen for when passenger accepts driver's bid
  useBidAcceptedNotifications(profileId);

  if (showSplash) {
    return <SplashScreen onComplete={finishSplash} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-card">
        <div className="animate-pulse text-primary font-semibold">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthForm onSuccess={() => {}} />;
  }

  if (!profileId) {
    return <main className="min-h-screen grid place-content-center gap-4 p-6 text-center">
      {profileError ? <>
        <p role="alert">Unable to load your profile. Check your connection and try again.</p>
        <button type="button" className="font-semibold text-primary" onClick={() => window.location.reload()}>Retry</button>
        <button type="button" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </> : <p role="status">Loading your profile…</p>}
    </main>;
  }

  // Determine if we're in active ride tracking mode
  const isActiveRideMode = activeRideMapState.showDriverToPickup || activeRideMapState.showPickupToDropoff;

  return (
    <div className="h-full relative flex flex-col overflow-hidden">
      {/* Live Map - Shows only locations relevant to current tab */}
      <section className="ride-map-frame" aria-label="Ride map">
        <MapBoundary>
          <Suspense fallback={<CampusMapPreview />}>
            <LiveMap
              locations={isDriverMode || isActiveRideMode ? NO_LOCATIONS : locations}
              focusedField={isDriverMode || isActiveRideMode ? null : focusedField}
              onLocationSelect={handleLocationSelect}
              selectedPickup={isDriverMode || isActiveRideMode ? null : selectedPickup}
              selectedDropoff={isDriverMode || isActiveRideMode ? null : selectedDropoff}
              driverLocation={activeRideMapState.driverLocation}
              pickupCoords={activeRideMapState.pickupCoords}
              dropoffCoords={activeRideMapState.dropoffCoords}
              showDriverToPickup={activeRideMapState.showDriverToPickup}
              showPickupToDropoff={activeRideMapState.showPickupToDropoff}
            />
          </Suspense>
        </MapBoundary>
      </section>

      {/* Header */}
      <AppHeader 
        isDriverMode={isDriverMode} 
        onModeChange={handleModeChange} 
        profileId={profileId}
        userEmail={user?.email ?? null}
      />

      {/* Bottom Sheet */}
      <BottomSheet isDriverMode={isDriverMode}>
        <Suspense fallback={<p role="status" className="p-4">Loading rides…</p>}>
        {isDriverMode ? (
          <DriverFeed 
            profileId={profileId} 
            userGender={userGender}
            onActiveRideMapStateChange={handleActiveRideMapStateChange}
          />
        ) : (
          <PassengerRideView 
            profileId={profileId} 
            userGender={userGender}
            focusedField={focusedField}
            onFocusChange={handleFocusChange}
            selectedLocation={selectedLocation}
            onRideTypeChange={handleRideTypeChange}
            onSelectedLocationsChange={handleSelectedLocationsChange}
            onActiveRideMapStateChange={handleActiveRideMapStateChange}
          />
        )}
        </Suspense>
      </BottomSheet>
    </div>
  );
};

export default Index;
