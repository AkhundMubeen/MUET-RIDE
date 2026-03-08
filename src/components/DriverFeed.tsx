import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNotificationAlerts } from "@/hooks/useNotificationAlerts";
import { useDriverLocationTracking } from "@/hooks/useDriverLocationTracking";
import { useLocations } from "@/hooks/useLocations";
import { useRideAutoComplete } from "@/hooks/useRideAutoComplete";
import RideCard from "./RideCard";
import RideChatSheet from "./RideChatSheet";
import BidCountdown from "./BidCountdown";
import { Button } from "./ui/button";
import { getPublicErrorMessage } from "@/lib/errorUtils";
import { ArrowRight } from "lucide-react";
import muetLogo from "@/assets/app-logo.png";

interface ActiveRideMapState {
  driverLocation: { latitude: number; longitude: number } | null;
  pickupCoords: { latitude: number; longitude: number } | null;
  dropoffCoords: { latitude: number; longitude: number } | null;
  showDriverToPickup: boolean;
  showPickupToDropoff: boolean;
}

interface DriverFeedProps {
  profileId: string | null;
  userGender: string | null;
  onActiveRideMapStateChange?: (state: ActiveRideMapState) => void;
}

interface RideWithPassenger {
  id: string;
  type: string;
  pickup: string;
  dropoff: string;
  offered_price: number;
  gender_filter: boolean;
  status: string;
  vehicle_type?: string;
  note?: string;
  passenger_id: string;
  driver_id?: string;
  created_at: string;
  passenger?: {
    full_name: string;
    phone: string;
    department?: string;
  };
  driver?: {
    full_name: string;
    phone: string;
    department?: string;
  };
}

interface PendingBid {
  id: string;
  counter_price: number;
  created_at: string;
  status: string;
  ride: {
    id: string;
    pickup: string;
    dropoff: string;
    offered_price: number;
    status: string;
    passenger?: {
      full_name: string;
      department?: string;
    };
  };
}

// Calculate distance between two points in meters using Haversine formula
function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

const DriverFeed = ({ profileId, userGender, onActiveRideMapStateChange }: DriverFeedProps) => {
  const [availableRides, setAvailableRides] = useState<RideWithPassenger[]>([]);
  const [acceptedRides, setAcceptedRides] = useState<RideWithPassenger[]>([]);
  const [myPendingBids, setMyPendingBids] = useState<PendingBid[]>([]);
  const [loading, setLoading] = useState(true);
  const [chatState, setChatState] = useState<{ rideId: string; otherPersonName: string } | null>(null);
  const [driverHasArrived, setDriverHasArrived] = useState(false);
  const { toast } = useToast();
  const { triggerAlert } = useNotificationAlerts();

  // Get all locations for coordinate lookup
  const { locations: campusLocations } = useLocations("campus");
  const { locations: cityLocations } = useLocations("city");
  const allLocations = [...campusLocations, ...cityLocations];

  // Get the first accepted ride for tracking
  const activeAcceptedRide = acceptedRides[0] || null;

  // Find coordinates for the active ride
  const pickupLocation = activeAcceptedRide?.pickup 
    ? allLocations.find(loc => loc.name === activeAcceptedRide.pickup)
    : null;
  const dropoffLocation = activeAcceptedRide?.dropoff
    ? allLocations.find(loc => loc.name === activeAcceptedRide.dropoff)
    : null;

  const pickupCoords = pickupLocation 
    ? { latitude: Number(pickupLocation.latitude), longitude: Number(pickupLocation.longitude) }
    : null;
  const dropoffCoords = dropoffLocation
    ? { latitude: Number(dropoffLocation.latitude), longitude: Number(dropoffLocation.longitude) }
    : null;

  // Track driver location when they have an accepted ride
  const { currentLocation: driverCurrentLocation } = useDriverLocationTracking({
    rideId: activeAcceptedRide?.id || null,
    driverId: profileId,
    isDriver: true,
    enabled: !!activeAcceptedRide,
  });

  // Reset arrival state and close chat when ride changes
  useEffect(() => {
    setDriverHasArrived(false);
    // Close chat if the current chatState.rideId no longer matches an accepted ride
    setChatState((prev) => {
      if (!prev) return null;
      const stillActive = acceptedRides.some((r) => r.id === prev.rideId);
      return stillActive ? prev : null;
    });
  }, [activeAcceptedRide?.id, acceptedRides]);

  // Check if driver has arrived at pickup (within 50 meters)
  useEffect(() => {
    if (!driverCurrentLocation || !pickupCoords || driverHasArrived) return;

    const distance = calculateDistance(
      driverCurrentLocation.latitude,
      driverCurrentLocation.longitude,
      pickupCoords.latitude,
      pickupCoords.longitude
    );

    // If driver is within 50 meters of pickup, mark as arrived
    if (distance <= 50) {
      setDriverHasArrived(true);
      triggerAlert("arrived");
      toast({
        title: "You've Arrived! 🚗",
        description: `You have arrived at the pickup location: ${activeAcceptedRide?.pickup}`,
      });
    }
  }, [driverCurrentLocation, pickupCoords, driverHasArrived, activeAcceptedRide?.pickup, toast, triggerAlert]);

  // Update parent with map state for driver's active ride
  useEffect(() => {
    if (!activeAcceptedRide || !pickupCoords || !dropoffCoords) {
      onActiveRideMapStateChange?.({
        driverLocation: null,
        pickupCoords: null,
        dropoffCoords: null,
        showDriverToPickup: false,
        showPickupToDropoff: false,
      });
      return;
    }

    if (driverHasArrived) {
      // Driver arrived at pickup - show red route from pickup to dropoff
      onActiveRideMapStateChange?.({
        driverLocation: null,
        pickupCoords,
        dropoffCoords,
        showDriverToPickup: false,
        showPickupToDropoff: true,
      });
    } else {
      // Driver en route to pickup - show blue route from driver to pickup
      onActiveRideMapStateChange?.({
        driverLocation: driverCurrentLocation,
        pickupCoords,
        dropoffCoords,
        showDriverToPickup: true,
        showPickupToDropoff: false,
      });
    }
  }, [activeAcceptedRide, pickupCoords, dropoffCoords, driverCurrentLocation, driverHasArrived, onActiveRideMapStateChange]);

  const handleOpenChat = (rideId: string, otherPersonName: string) => {
    setChatState({ rideId, otherPersonName });
  };

  const handleCloseChat = () => {
    setChatState(null);
  };

  const fetchRides = async () => {
    try {
      // Fetch available pending rides
      const { data: pendingData, error: pendingError } = await supabase
        .from("rides")
        .select(`
          *,
          passenger:profiles!rides_passenger_id_fkey (
            full_name,
            phone,
            department
          )
        `)
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (pendingError) throw pendingError;

      // Filter rides based on gender
      let filteredRides = pendingData || [];
      if (userGender !== "female") {
        filteredRides = filteredRides.filter((r) => !r.gender_filter);
      }
      // Exclude own rides
      if (profileId) {
        filteredRides = filteredRides.filter((r) => r.passenger_id !== profileId);
      }

      setAvailableRides(filteredRides as RideWithPassenger[]);

      // Fetch driver's accepted rides
      if (profileId) {
        const { data: acceptedData, error: acceptedError } = await supabase
          .from("rides")
          .select(`
            *,
            passenger:profiles!rides_passenger_id_fkey (
              full_name,
              phone,
              department
            ),
            driver:profiles!rides_driver_id_fkey (
              full_name,
              phone,
              department
            )
          `)
          .eq("driver_id", profileId)
          .eq("status", "accepted")
          .order("created_at", { ascending: false });

        if (acceptedError) throw acceptedError;

        setAcceptedRides(acceptedData as RideWithPassenger[]);

        // Fetch driver's own pending bids
        const { data: bidsData, error: bidsError } = await supabase
          .from("bids")
          .select(`
            id,
            counter_price,
            created_at,
            status,
            ride:rides!bids_ride_id_fkey (
              id,
              pickup,
              dropoff,
              offered_price,
              status,
              passenger:profiles!rides_passenger_id_fkey (
                full_name,
                department
              )
            )
          `)
          .eq("driver_id", profileId)
          .eq("status", "pending")
          .order("created_at", { ascending: false });

        if (bidsError) throw bidsError;

        setMyPendingBids((bidsData || []) as unknown as PendingBid[]);
      }
    } catch (error: any) {
      console.error("Error fetching rides:", error);
    } finally {
      setLoading(false);
    }
  };

  // Auto-complete ride after 30 minutes if driver doesn't manually complete
  useRideAutoComplete({
    rideId: activeAcceptedRide?.id || null,
    rideStatus: activeAcceptedRide?.status || null,
    rideCreatedAt: activeAcceptedRide?.created_at || null,
    driverProfileId: profileId,
    isDriver: true,
    onComplete: () => {
      triggerAlert("complete");
      fetchRides();
    },
  });

  useEffect(() => {
    fetchRides();

    // Subscribe to realtime updates for rides
    const ridesChannel = supabase
      .channel("driver-rides-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rides",
        },
        () => {
          fetchRides();
        }
      )
      .subscribe();

    // Subscribe to realtime updates for bids (to update pending offers section)
    const bidsChannel = supabase
      .channel("driver-bids-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bids",
        },
        () => {
          fetchRides();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ridesChannel);
      supabase.removeChannel(bidsChannel);
    };
  }, [profileId, userGender]);

  const handleAccept = async (rideId: string, price: number) => {
    if (!profileId) {
      toast({
        title: "Please login first",
        variant: "destructive",
      });
      return;
    }

    try {
      // Use atomic database function with row locking to prevent race conditions
      const { data, error } = await supabase.rpc("accept_ride", {
        p_ride_id: rideId,
        p_driver_id: profileId,
        p_final_price: price,
      });

      if (error) throw error;

      // Cast the result to the expected type
      const result = data as { success: boolean; error?: string; passenger_id?: string; dropoff?: string } | null;

      // Check if the atomic operation succeeded
      if (!result?.success) {
        toast({
          title: "Ride unavailable",
          description: result?.error || "This ride was just taken by another driver",
          variant: "destructive",
        });
        fetchRides();
        return;
      }

      // Send push notification to passenger
      if (result?.passenger_id) {
        supabase.functions.invoke("send-push-notification", {
          body: {
            profile_id: result.passenger_id,
            title: "Congrats! Your Ride Got Accepted! 🎉",
            body: `A driver has accepted your ride to ${result.dropoff} for ${price} PKR!`,
            url: "/",
          },
        }).catch((err) => console.error("Push notification error:", err));
      }

      triggerAlert("accept");
      toast({
        title: "Ride accepted!",
        description: "Contact the passenger to arrange pickup",
      });

      fetchRides();
    } catch (error: any) {
      console.error("Accept ride error:", error);
      toast({
        title: "Error",
        description: getPublicErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  const handleBid = async (rideId: string, price: number) => {
    if (!profileId) {
      toast({
        title: "Please login first",
        variant: "destructive",
      });
      return;
    }

    try {
      // Delete any existing pending bid from this driver for this ride
      await supabase
        .from("bids")
        .delete()
        .eq("ride_id", rideId)
        .eq("driver_id", profileId)
        .eq("status", "pending");

      // Insert new bid
      const { error } = await supabase.from("bids").insert({
        ride_id: rideId,
        driver_id: profileId,
        counter_price: price,
        status: "pending",
      });

      if (error) throw error;

      // Update ride status to negotiating
      await supabase
        .from("rides")
        .update({ status: "negotiating" })
        .eq("id", rideId);

      toast({
        title: "Offer sent!",
        description: `Your offer of ${price} PKR has been sent`,
      });
    } catch (error: any) {
      console.error("Bid error:", error);
      toast({
        title: "Error",
        description: getPublicErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  const handleCompleteRide = async (rideId: string) => {
    console.log("handleCompleteRide called with rideId:", rideId);
    if (!profileId) {
      toast({
        title: "Please login first",
        variant: "destructive",
      });
      return;
    }

    try {
      // Use atomic database function with row locking for security
      const { data, error } = await supabase.rpc("complete_ride", {
        p_ride_id: rideId,
        p_driver_id: profileId,
      });

      if (error) throw error;

      const result = data as { success: boolean; error?: string; passenger_id?: string; dropoff?: string } | null;

      if (!result?.success) {
        toast({
          title: "Cannot complete ride",
          description: result?.error || "Something went wrong",
          variant: "destructive",
        });
        fetchRides();
        return;
      }

      triggerAlert("complete");
      toast({
        title: "Ride completed!",
        description: "Thank you for driving",
      });

      // Send push notification to passenger
      if (result.passenger_id) {
        supabase.functions.invoke("send-push-notification", {
          body: {
            profile_id: result.passenger_id,
            title: "Ride Completed! 🎉",
            body: `Your ride to ${result.dropoff} has been completed. Thank you for riding with MUET Drive!`,
            url: "/",
          },
        }).catch((err) => console.error("Push notification error:", err));
      }

      fetchRides();
    } catch (error: any) {
      console.error("Error completing ride:", error);
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="ride-card animate-pulse">
            <div className="h-12 bg-muted rounded-lg mb-3" />
            <div className="h-4 bg-muted rounded w-3/4 mb-2" />
            <div className="h-4 bg-muted rounded w-1/2" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Accepted Rides Section */}
      {acceptedRides.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-foreground">Your Active Rides</h2>
          {acceptedRides.map((ride) => (
            <RideCard
              key={ride.id}
              ride={ride}
              isDriverView={true}
              onComplete={handleCompleteRide}
              currentProfileId={profileId || undefined}
              onOpenChat={handleOpenChat}
            />
          ))}
        </div>
      )}

      {/* Pending Offers Section - Driver's own bids awaiting response */}
      {myPendingBids.filter((bid) => {
        const created = new Date(bid.created_at).getTime();
        const expiresAt = created + 60 * 1000;
        const isNotExpired = Date.now() < expiresAt;
        // Exclude bids for rides that are accepted or completed
        const isRideActive = bid.ride.status === "pending" || bid.ride.status === "negotiating";
        return isNotExpired && isRideActive;
      }).length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-foreground">Your Pending Offers</h2>
          {myPendingBids.filter((bid) => {
            const created = new Date(bid.created_at).getTime();
            const expiresAt = created + 60 * 1000;
            const isNotExpired = Date.now() < expiresAt;
            // Exclude bids for rides that are accepted or completed
            const isRideActive = bid.ride.status === "pending" || bid.ride.status === "negotiating";
            return isNotExpired && isRideActive;
          }).map((bid) => (
            <div key={bid.id} className="ride-card animate-fade-in">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-lg">⏳</span>
                  <p className="font-semibold text-foreground">Awaiting Response</p>
                </div>
                <BidCountdown createdAt={bid.created_at} />
              </div>
              <div className="flex items-center gap-2 text-sm mb-2">
                <span className="font-medium text-foreground">{bid.ride.pickup}</span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium text-foreground">{bid.ride.dropoff}</span>
              </div>
              <p className="text-sm text-muted-foreground mb-2">
                Passenger: <span className="text-foreground">{bid.ride.passenger?.full_name || "Unknown"}</span>
              </p>
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  Their offer: <span className="font-semibold text-foreground">{bid.ride.offered_price} PKR</span>
                </p>
                <p className="text-sm">
                  Your bid: <span className="font-bold text-primary">{bid.counter_price} PKR</span>
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Available Rides Section */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <img src={muetLogo} alt="MUET" className="h-8 w-8 object-contain" />
          <h2 className="text-lg font-bold text-foreground">Available Rides</h2>
        </div>
        {availableRides.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-4xl mb-4">🚗</p>
            <p className="text-lg font-medium text-foreground">No rides available</p>
            <p className="text-sm text-muted-foreground mt-1">
              Check back later for new ride requests
            </p>
          </div>
        ) : (
          availableRides.map((ride) => (
            <RideCard
              key={ride.id}
              ride={ride}
              isDriverView={true}
              onAccept={handleAccept}
              onBid={handleBid}
            />
          ))
        )}
      </div>

      {/* Chat Sheet */}
      {chatState && profileId && (
        <RideChatSheet
          isOpen={!!chatState}
          onClose={handleCloseChat}
          rideId={chatState.rideId}
          currentProfileId={profileId}
          otherPersonName={chatState.otherPersonName}
        />
      )}
    </div>
  );
};

export default DriverFeed;
