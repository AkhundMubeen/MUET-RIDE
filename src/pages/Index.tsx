import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import SplashScreen from "@/components/SplashScreen";
import AppHeader from "@/components/AppHeader";
import BottomSheet from "@/components/BottomSheet";
import PassengerRideView from "@/components/PassengerRideView";
import DriverFeed from "@/components/DriverFeed";
import AuthForm from "@/components/AuthForm";
import LiveMap from "@/components/LiveMap";
import { usePresenceHeartbeat } from "@/hooks/usePresenceHeartbeat";
import { useBidExpiryNotifications } from "@/hooks/useBidExpiryNotifications";
import { useBidAcceptedNotifications } from "@/hooks/useBidAcceptedNotifications";
import { useLocations } from "@/hooks/useLocations";
import { useToast } from "@/hooks/use-toast";
import type { User } from "@supabase/supabase-js";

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
  const [isDriverMode, setIsDriverMode] = useState(() => {
    const savedMode = localStorage.getItem('userMode');
    return savedMode === 'driver';
  });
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
  const { locations } = useLocations(rideType);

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

  // Persist driver mode to localStorage - check for active rides/bids first
  const handleModeChange = (newMode: boolean) => {
    const previousMode = isDriverMode;
    
    // Optimistically update immediately for smooth UX
    setIsDriverMode(newMode);
    localStorage.setItem('userMode', newMode ? 'driver' : 'passenger');

    // Then validate in background and revert if needed
    (async () => {
      // Check when switching TO driver mode (passenger has active ride)
      if (newMode && profileId) {
        const { data: activeRide } = await supabase
          .from("rides")
          .select("id, status")
          .eq("passenger_id", profileId)
          .in("status", ["pending", "negotiating", "accepted"])
          .maybeSingle();

        if (activeRide) {
          // Revert the change
          setIsDriverMode(previousMode);
          localStorage.setItem('userMode', previousMode ? 'driver' : 'passenger');
          toast({
            title: "Cannot switch to Driver Mode",
            description: activeRide.status === "accepted" 
              ? "You have an accepted ride in progress." 
              : "You have a pending ride request.",
            variant: "destructive",
          });
          return;
        }
      }

      // Check when switching FROM driver mode - only block if in "engaged state"
      if (!newMode && profileId) {
        // Active Bid = a pending counter-offer the driver sent for a ride that is still active
        const { data: pendingBids } = await supabase
          .from("bids")
          .select("id, created_at, ride:rides!bids_ride_id_fkey(status)")
          .eq("driver_id", profileId)
          .eq("status", "pending")
          .limit(10);

        const hasPendingBid =
          (pendingBids ?? []).some((b: any) =>
            ["pending", "negotiating", "accepted", "arrived", "in_progress"].includes(
              b?.ride?.status,
            ),
          );

        // Active Ride = driver is assigned to an ongoing ride
        const { data: activeRide } = await supabase
          .from("rides")
          .select("id")
          .eq("driver_id", profileId)
          .in("status", ["accepted", "arrived", "in_progress"])
          .limit(1)
          .maybeSingle();

        if (hasPendingBid || activeRide) {
          // Revert the change
          setIsDriverMode(previousMode);
          localStorage.setItem('userMode', previousMode ? 'driver' : 'passenger');
          toast({
            title: "Cannot switch modes",
            description:
              "Cannot switch modes while you have a pending offer or active ride.",
            variant: "destructive",
          });
          return;
        }
      }
    })();
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setUser(session?.user ?? null);
        if (session?.user) {
          setTimeout(() => fetchProfile(session.user.id), 0);
        } else {
          setProfileId(null);
          setUserGender(null);
        }
        setLoading(false);
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchProfile = async (userId: string) => {
    const { data } = await supabase
      .from("profiles")
      .select("id, gender")
      .eq("user_id", userId)
      .maybeSingle();

    if (data) {
      setProfileId(data.id);
      setUserGender(data.gender);
    }
  };

  // Update presence heartbeat every 60 seconds
  usePresenceHeartbeat(profileId, isDriverMode);

  // Always listen for bid-expiry delete events for the current user's profile
  useBidExpiryNotifications(profileId);

  // Listen for when passenger accepts driver's bid
  useBidAcceptedNotifications(profileId);

  if (showSplash) {
    return <SplashScreen onComplete={() => {
      sessionStorage.setItem('splashShown', 'true');
      setShowSplash(false);
    }} />;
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

  // Determine if we're in active ride tracking mode
  const isActiveRideMode = activeRideMapState.showDriverToPickup || activeRideMapState.showPickupToDropoff;

  return (
    <div className="h-full relative flex flex-col overflow-hidden">
      {/* Live Map - Shows only locations relevant to current tab */}
      <LiveMap 
        locations={isDriverMode || isActiveRideMode ? [] : locations}
        focusedField={isDriverMode || isActiveRideMode ? null : focusedField}
        onLocationSelect={handleLocationSelect}
        selectedPickup={isDriverMode || isActiveRideMode ? null : selectedPickup}
        selectedDropoff={isDriverMode || isActiveRideMode ? null : selectedDropoff}
        // Active ride tracking props
        driverLocation={activeRideMapState.driverLocation}
        pickupCoords={activeRideMapState.pickupCoords}
        dropoffCoords={activeRideMapState.dropoffCoords}
        showDriverToPickup={activeRideMapState.showDriverToPickup}
        showPickupToDropoff={activeRideMapState.showPickupToDropoff}
      />

      {/* Header */}
      <AppHeader 
        isDriverMode={isDriverMode} 
        onModeChange={handleModeChange} 
        profileId={profileId}
        userEmail={user?.email ?? null}
      />

      {/* Bottom Sheet */}
      <BottomSheet isDriverMode={isDriverMode}>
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
      </BottomSheet>
    </div>
  );
};

export default Index;
