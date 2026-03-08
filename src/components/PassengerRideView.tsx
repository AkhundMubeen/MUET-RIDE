import { useEffect, useState, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNotificationAlerts } from "@/hooks/useNotificationAlerts";
import { useLocations } from "@/hooks/useLocations";
import { useDriverLocationSubscription } from "@/hooks/useDriverLocationSubscription";
import { useRideAutoComplete } from "@/hooks/useRideAutoComplete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import RideCard from "./RideCard";
import RideChatSheet from "./RideChatSheet";
import muetLogo from "@/assets/app-logo.png";

const VEHICLE_TYPES = [
  { value: "bike", label: "Bike", icon: "🏍️" },
  { value: "rickshaw", label: "Rickshaw", icon: "🛺" },
  { value: "car", label: "Car", icon: "🚗" },
];

interface ActiveRideMapState {
  driverLocation: { latitude: number; longitude: number } | null;
  pickupCoords: { latitude: number; longitude: number } | null;
  dropoffCoords: { latitude: number; longitude: number } | null;
  showDriverToPickup: boolean;
  showPickupToDropoff: boolean;
}

interface PassengerRideViewProps {
  profileId: string | null;
  userGender?: string | null;
  focusedField?: "pickup" | "dropoff" | null;
  onFocusChange?: (field: "pickup" | "dropoff" | null) => void;
  selectedLocation?: string | null;
  onRideTypeChange?: (type: "campus" | "city") => void;
  onSelectedLocationsChange?: (pickup: string, dropoff: string) => void;
  onActiveRideMapStateChange?: (state: ActiveRideMapState) => void;
}

interface Bid {
  id: string;
  counter_price: number;
  driver_id: string;
  status: string;
  created_at: string;
  driver?: {
    full_name: string;
    phone: string;
    department?: string;
  };
}

interface RideWithDetails {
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
  bids: Bid[];
}

const AUTO_CANCEL_TIMEOUT = 300000; // 5 minutes
const BID_EXPIRY_TIMEOUT = 60000;

const PassengerRideView = ({ 
  profileId, 
  userGender,
  focusedField,
  onFocusChange,
  selectedLocation,
  onRideTypeChange,
  onSelectedLocationsChange,
  onActiveRideMapStateChange,
}: PassengerRideViewProps) => {
  const { toast } = useToast();
  const { triggerAlert } = useNotificationAlerts();

  // Form state
  const [rideType, setRideType] = useState<"campus" | "city">("campus");
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [femaleOnly, setFemaleOnly] = useState(false);
  const [fare, setFare] = useState("");
  const [vehicleType, setVehicleType] = useState("bike");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Active ride state
  const [activeRide, setActiveRide] = useState<RideWithDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [chatState, setChatState] = useState<{ rideId: string; otherPersonName: string } | null>(null);
  const [countdown, setCountdown] = useState<number>(0);
  
  const rideTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const bidTimeoutRefs = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const previousBidsRef = useRef<Set<string>>(new Set());

  // Use the locations hook for current form selection
  const { locations, loading: locationsLoading } = useLocations(rideType);
  
  // Also get locations for active ride's type (might be different from current selection)
  const activeRideType = (activeRide?.type as "campus" | "city") || rideType;
  const { locations: activeRideLocations } = useLocations(activeRideType);

  // Get pickup/dropoff coordinates for the active ride using ride's type locations
  const pickupLocation = activeRide?.pickup 
    ? activeRideLocations.find(loc => loc.name === activeRide.pickup)
    : null;
  const dropoffLocation = activeRide?.dropoff
    ? activeRideLocations.find(loc => loc.name === activeRide.dropoff)
    : null;

  const pickupCoords = pickupLocation 
    ? { latitude: Number(pickupLocation.latitude), longitude: Number(pickupLocation.longitude) }
    : null;
  const dropoffCoords = dropoffLocation
    ? { latitude: Number(dropoffLocation.latitude), longitude: Number(dropoffLocation.longitude) }
    : null;

  // Subscribe to driver location updates for accepted rides
  const { driverLocation, hasArrived } = useDriverLocationSubscription({
    rideId: activeRide?.status === "accepted" ? activeRide.id : null,
    pickupLocation: pickupCoords,
    driverName: activeRide?.driver?.full_name || null,
    enabled: activeRide?.status === "accepted",
  });


  // Update parent with active ride map state
  useEffect(() => {
    // For pending/negotiating rides - show the red pickup→dropoff route
    if (activeRide && (activeRide.status === "pending" || activeRide.status === "negotiating")) {
      if (pickupCoords && dropoffCoords) {
        onActiveRideMapStateChange?.({
          driverLocation: null,
          pickupCoords,
          dropoffCoords,
          showDriverToPickup: false,
          showPickupToDropoff: true,
        });
      }
      return;
    }

    if (!activeRide || activeRide.status !== "accepted") {
      // No active ride - reset map state
      onActiveRideMapStateChange?.({
        driverLocation: null,
        pickupCoords: null,
        dropoffCoords: null,
        showDriverToPickup: false,
        showPickupToDropoff: false,
      });
      return;
    }

    if (hasArrived) {
      // Driver arrived - show pickup to dropoff route
      onActiveRideMapStateChange?.({
        driverLocation: null,
        pickupCoords,
        dropoffCoords,
        showDriverToPickup: false,
        showPickupToDropoff: true,
      });
    } else if (driverLocation) {
      // Driver en route - show driver to pickup route
      onActiveRideMapStateChange?.({
        driverLocation,
        pickupCoords,
        dropoffCoords: null,
        showDriverToPickup: true,
        showPickupToDropoff: false,
      });
    }
  }, [activeRide, driverLocation, hasArrived, pickupCoords, dropoffCoords, onActiveRideMapStateChange]);

  // Notify parent when ride type changes
  useEffect(() => {
    onRideTypeChange?.(rideType);
  }, [rideType, onRideTypeChange]);

  // Reset pickup/dropoff when switching ride type
  useEffect(() => {
    setPickup("");
    setDropoff("");
    onSelectedLocationsChange?.("", "");
  }, [rideType, onSelectedLocationsChange]);

  // Handle location selection from map
  useEffect(() => {
    if (selectedLocation && focusedField) {
      if (focusedField === "pickup") {
        setPickup(selectedLocation);
        onSelectedLocationsChange?.(selectedLocation, dropoff);
      } else if (focusedField === "dropoff") {
        setDropoff(selectedLocation);
        onSelectedLocationsChange?.(pickup, selectedLocation);
      }
    }
  }, [selectedLocation, focusedField]);

  // Notify parent of pickup/dropoff changes
  useEffect(() => {
    onSelectedLocationsChange?.(pickup, dropoff);
  }, [pickup, dropoff, onSelectedLocationsChange]);

  // Fetch active ride
  const fetchActiveRide = async () => {
    if (!profileId) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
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
          ),
          bids (
            id,
            counter_price,
            driver_id,
            status,
            created_at,
            driver:profiles!bids_driver_id_fkey (
              full_name,
              phone,
              department
            )
          )
        `)
        .eq("passenger_id", profileId)
        .in("status", ["pending", "negotiating", "accepted"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        // Filter out expired pending bids
        const now = Date.now();
        const rideWithFilteredBids = {
          ...data,
          bids: (data.bids as Bid[]).filter(bid => {
            if (bid.status !== 'pending') return true;
            const bidAge = now - new Date(bid.created_at).getTime();
            return bidAge < BID_EXPIRY_TIMEOUT;
          })
        } as RideWithDetails;
        setActiveRide(rideWithFilteredBids);
      } else {
        setActiveRide(null);
      }
    } catch (error: any) {
      console.error("Error fetching active ride:", error);
    } finally {
      setLoading(false);
    }
  };

  // Auto-complete ride after 30 minutes if driver doesn't manually complete
  useRideAutoComplete({
    rideId: activeRide?.id || null,
    rideStatus: activeRide?.status || null,
    rideCreatedAt: activeRide?.created_at || null,
    driverProfileId: null,
    isDriver: false,
    onComplete: () => {
      triggerAlert("complete");
      fetchActiveRide();
    },
  });

  // Countdown timer for pending ride
  useEffect(() => {
    if (activeRide?.status === "pending") {
      const updateCountdown = () => {
        const createdAt = new Date(activeRide.created_at).getTime();
        const now = Date.now();
        const elapsed = now - createdAt;
        const remaining = Math.max(0, AUTO_CANCEL_TIMEOUT - elapsed);
        setCountdown(remaining);
        
        if (remaining <= 0) {
          handleAutoCancel();
        }
      };

      updateCountdown();
      const intervalId = setInterval(updateCountdown, 1000);

      const createdAt = new Date(activeRide.created_at).getTime();
      const now = Date.now();
      const elapsed = now - createdAt;
      const remaining = AUTO_CANCEL_TIMEOUT - elapsed;

      if (remaining > 0) {
        rideTimeoutRef.current = setTimeout(() => {
          handleAutoCancel();
        }, remaining);
      }

      return () => {
        clearInterval(intervalId);
        if (rideTimeoutRef.current) {
          clearTimeout(rideTimeoutRef.current);
          rideTimeoutRef.current = null;
        }
      };
    } else {
      setCountdown(0);
    }

    return () => {
      if (rideTimeoutRef.current) {
        clearTimeout(rideTimeoutRef.current);
        rideTimeoutRef.current = null;
      }
    };
  }, [activeRide?.id, activeRide?.status, activeRide?.created_at]);

  // Auto-expiry for pending bids
  useEffect(() => {
    if (!activeRide) return;

    const pendingBids = activeRide.bids.filter(bid => bid.status === 'pending');

    pendingBids.forEach((bid) => {
      if (!bidTimeoutRefs.current.has(bid.id)) {
        const createdAt = new Date(bid.created_at).getTime();
        const now = Date.now();
        const elapsed = now - createdAt;
        const remaining = BID_EXPIRY_TIMEOUT - elapsed;

        if (remaining <= 0) {
          handleExpireBid(bid.id, bid.driver?.full_name, bid.counter_price);
        } else {
          const timeout = setTimeout(() => {
            handleExpireBid(bid.id, bid.driver?.full_name, bid.counter_price);
          }, remaining);
          bidTimeoutRefs.current.set(bid.id, timeout);
        }
      }
    });

    // Cleanup old timeouts
    bidTimeoutRefs.current.forEach((timeout, bidId) => {
      if (!pendingBids.some(b => b.id === bidId)) {
        clearTimeout(timeout);
        bidTimeoutRefs.current.delete(bidId);
      }
    });

    return () => {
      bidTimeoutRefs.current.forEach((timeout) => clearTimeout(timeout));
    };
  }, [activeRide?.bids]);

  // Realtime subscriptions
  useEffect(() => {
    fetchActiveRide();

    const ridesChannel = supabase
      .channel("passenger-ride-realtime")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rides" },
        (payload) => {
          const updatedRide = payload.new as { id: string; status: string; passenger_id: string; dropoff: string };
          if (updatedRide.passenger_id === profileId && updatedRide.status === "completed") {
            triggerAlert("complete");
            toast({
              title: "Ride Completed! 🎉",
              description: `Your ride to ${updatedRide.dropoff} has been marked as completed.`,
            });
          }
          fetchActiveRide();
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "rides" },
        () => fetchActiveRide()
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "rides" },
        () => fetchActiveRide()
      )
      .subscribe();

    const bidsChannel = supabase
      .channel("passenger-bids-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "bids" },
        (payload) => {
          const newBid = payload.new as { id: string };
          if (newBid && !previousBidsRef.current.has(newBid.id)) {
            previousBidsRef.current.add(newBid.id);
            triggerAlert("bid");
          }
          fetchActiveRide();
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "bids" },
        () => fetchActiveRide()
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "bids" },
        () => fetchActiveRide()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ridesChannel);
      supabase.removeChannel(bidsChannel);
    };
  }, [profileId]);

  const handleExpireBid = async (bidId: string, driverName?: string, price?: number) => {
    try {
      if (driverName) {
        toast({
          title: "Counter offer expired",
          description: `Counter offer by ${driverName} of ${price} PKR expired!`,
        });
      }
      await supabase.from("bids").delete().eq("id", bidId);
      fetchActiveRide();
    } catch (error) {
      console.error("Error expiring bid:", error);
    }
  };

  const handleAutoCancel = async () => {
    if (!activeRide) return;
    try {
      await supabase.from("bids").delete().eq("ride_id", activeRide.id);
      await supabase.from("rides").update({ status: "cancelled" }).eq("id", activeRide.id);
      toast({
        title: "Request expired",
        description: "Your ride request has been automatically cancelled",
      });
      fetchActiveRide();
    } catch (error) {
      console.error("Error auto-cancelling ride:", error);
    }
  };

  const handleCancelRide = async () => {
    if (!activeRide) return;
    setCancelling(true);
    try {
      await supabase.from("bids").delete().eq("ride_id", activeRide.id);
      const { error } = await supabase
        .from("rides")
        .update({ status: "cancelled" })
        .eq("id", activeRide.id);

      if (error) throw error;

      toast({
        title: "Ride cancelled",
        description: "Your ride request has been cancelled",
      });
      fetchActiveRide();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmit = async () => {
    if (!profileId) {
      toast({
        title: "Please login first",
        description: "You need to be logged in to request a ride",
        variant: "destructive",
      });
      return;
    }

    if (!pickup || !dropoff || !fare) {
      toast({
        title: "Missing information",
        description: "Please fill in all required fields",
        variant: "destructive",
      });
      return;
    }

    if (pickup === dropoff) {
      toast({
        title: "Invalid selection",
        description: "Pickup and dropoff locations must be different",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.from("rides").insert({
        passenger_id: profileId,
        type: rideType,
        pickup,  // Store actual DB name
        dropoff, // Store actual DB name
        offered_price: parseFloat(fare),
        gender_filter: femaleOnly,
        vehicle_type: vehicleType,
        note: note.trim() || null,
        status: "pending",
      });

      if (error) throw error;

      toast({
        title: "Ride requested!",
        description: "Waiting for drivers to respond...",
      });

      // Reset form
      setPickup("");
      setDropoff("");
      setFare("");
      setFemaleOnly(false);
      setVehicleType("bike");
      setNote("");

      fetchActiveRide();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to request ride",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptBid = async (bidId: string, rideId: string, driverId: string) => {
    try {
      const { data: bidData } = await supabase
        .from("bids")
        .select("counter_price")
        .eq("id", bidId)
        .single();

      await supabase.from("bids").update({ status: "accepted" }).eq("id", bidId);
      await supabase.from("bids").update({ status: "declined" }).eq("ride_id", rideId).neq("id", bidId);

      const { data: rideData } = await supabase
        .from("rides")
        .update({
          status: "accepted",
          driver_id: driverId,
          final_price: bidData?.counter_price,
        })
        .eq("id", rideId)
        .select("dropoff")
        .single();

      supabase.functions.invoke("send-push-notification", {
        body: {
          profile_id: driverId,
          title: "Bid Accepted! 🎉",
          body: `Your bid of ${bidData?.counter_price} PKR for ride to ${rideData?.dropoff || "destination"} has been accepted!`,
          url: "/",
        },
      }).catch((err) => console.error("Push notification error:", err));

      triggerAlert("accept");
      toast({
        title: "Bid accepted!",
        description: "Contact the driver to arrange your ride",
      });

      fetchActiveRide();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleDeclineBid = async (bidId: string) => {
    try {
      await supabase.from("bids").update({ status: "declined" }).eq("id", bidId);
      toast({ title: "Bid declined" });
      fetchActiveRide();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handlePassengerCounter = async (rideId: string, price: number) => {
    try {
      const { error } = await supabase.from("rides").update({ offered_price: price }).eq("id", rideId);
      if (error) throw error;

      await supabase.from("bids").update({ status: "countered" }).eq("ride_id", rideId).eq("status", "pending");
      await supabase.from("rides").update({ status: "pending" }).eq("id", rideId);

      toast({
        title: "Counter offer sent!",
        description: `Your offer of ${price} PKR has been sent to drivers`,
      });

      fetchActiveRide();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleOpenChat = (rideId: string, otherPersonName: string) => {
    setChatState({ rideId, otherPersonName });
  };

  const handleCloseChat = () => {
    setChatState(null);
  };

  // Get display name for the currently selected value
  const getDisplayName = (name: string): string => {
    const loc = locations.find((l) => l.name === name);
    return loc?.displayName || name;
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-muted rounded-2xl animate-pulse" />
      </div>
    );
  }

  // STATE B: Active ride exists - show ride status view
  if (activeRide) {
    const countdownSeconds = Math.ceil(countdown / 1000);
    const progressPercent = (countdown / AUTO_CANCEL_TIMEOUT) * 100;

    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <img src={muetLogo} alt="MUET" className="h-8 w-8 object-contain" />
          <h2 className="text-lg font-bold text-foreground">Your Active Ride</h2>
        </div>

        {/* Countdown Timer for pending rides */}
        {activeRide.status === "pending" && countdown > 0 && (
          <div className="bg-muted/50 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                </span>
                Searching for drivers...
              </span>
              <span className={`font-semibold tabular-nums ${countdownSeconds <= 30 ? 'text-destructive' : 'text-foreground'}`}>
                {Math.floor(countdownSeconds / 60)}:{(countdownSeconds % 60).toString().padStart(2, '0')}
              </span>
            </div>
            <Progress 
              value={progressPercent} 
              className="h-1.5"
            />
          </div>
        )}

        <RideCard
          ride={activeRide}
          isDriverView={false}
          bids={activeRide.bids}
          currentProfileId={profileId || undefined}
          onAcceptBid={handleAcceptBid}
          onDeclineBid={handleDeclineBid}
          onPassengerCounter={handlePassengerCounter}
          onOpenChat={handleOpenChat}
        />

        {activeRide.status !== "accepted" && (
          <Button
            onClick={handleCancelRide}
            disabled={cancelling}
            variant="destructive"
            className="w-full rounded-xl h-12"
          >
            {cancelling ? "Cancelling..." : "Cancel Request"}
          </Button>
        )}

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
  }

  // STATE A: No active ride - show the form
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <img src={muetLogo} alt="MUET" className="h-8 w-8 object-contain" />
        <h2 className="text-lg font-bold text-foreground">Request a Ride</h2>
      </div>

      <Tabs value={rideType} onValueChange={(v) => setRideType(v as "campus" | "city")}>
        <TabsList className="grid w-full grid-cols-2 bg-muted rounded-2xl p-1 h-auto">
          <TabsTrigger
            value="campus"
            className="rounded-xl py-3 text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Campus Ride
          </TabsTrigger>
          <TabsTrigger
            value="city"
            className="rounded-xl py-3 text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            City Commute
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="pickup" className="text-xs text-muted-foreground uppercase tracking-wide">
            Pickup
          </Label>
          <Select 
            value={pickup} 
            onValueChange={setPickup}
            onOpenChange={(open) => {
              if (open) onFocusChange?.("pickup");
              else onFocusChange?.(null);
            }}
          >
            <SelectTrigger id="pickup" className="h-12 rounded-xl">
              <SelectValue placeholder={locationsLoading ? "Loading..." : "Select pickup location"}>
                {pickup && getDisplayName(pickup)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-background border shadow-lg z-50">
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.name}>
                  {loc.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="dropoff" className="text-xs text-muted-foreground uppercase tracking-wide">
            Dropoff
          </Label>
          <Select 
            value={dropoff} 
            onValueChange={setDropoff}
            onOpenChange={(open) => {
              if (open) onFocusChange?.("dropoff");
              else onFocusChange?.(null);
            }}
          >
            <SelectTrigger id="dropoff" className="h-12 rounded-xl">
              <SelectValue placeholder={locationsLoading ? "Loading..." : "Select dropoff location"}>
                {dropoff && getDisplayName(dropoff)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-background border shadow-lg z-50">
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.name}>
                  {loc.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="vehicle" className="text-xs text-muted-foreground uppercase tracking-wide">
            Vehicle Type
          </Label>
          <Select value={vehicleType} onValueChange={setVehicleType}>
            <SelectTrigger id="vehicle" className="h-12 rounded-xl">
              <SelectValue placeholder="Select vehicle" />
            </SelectTrigger>
            <SelectContent className="bg-background border shadow-lg z-50">
              {VEHICLE_TYPES.map((v) => (
                <SelectItem key={v.value} value={v.value}>
                  <span className="flex items-center gap-2">
                    <span>{v.icon}</span>
                    <span>{v.label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {userGender?.toLowerCase() !== 'male' && (
          <div className="flex items-center justify-between py-2">
            <div className="flex items-center gap-2">
              <span className="text-lg">👩</span>
              <Label htmlFor="female-only" className="text-sm font-medium">
                Female Only
              </Label>
            </div>
            <Switch
              id="female-only"
              checked={femaleOnly}
              onCheckedChange={setFemaleOnly}
              className="data-[state=checked]:bg-female"
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="fare" className="text-xs text-muted-foreground uppercase tracking-wide">
            Offer your fare (PKR)
          </Label>
          <Input
            id="fare"
            type="number"
            placeholder="60"
            value={fare}
            onChange={(e) => setFare(e.target.value)}
            className="h-12 rounded-xl text-lg font-semibold"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="note" className="text-xs text-muted-foreground uppercase tracking-wide">
            Note for Driver (Optional)
          </Label>
          <Textarea
            id="note"
            placeholder="E.g., Waiting near HBL Bank..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-xl resize-none min-h-[48px]"
            rows={1}
          />
        </div>
      </div>

      <Button
        onClick={handleSubmit}
        disabled={submitting || !profileId || locationsLoading}
        className="w-full h-14 rounded-2xl text-base font-bold bg-primary hover:bg-primary/90 text-primary-foreground"
      >
        {submitting
          ? "Requesting..."
          : `Find ${rideType === "campus" ? "Campus" : "City"} Ride`}
      </Button>
      
      <div className="pb-6" />
    </div>
  );
};

export default PassengerRideView;
