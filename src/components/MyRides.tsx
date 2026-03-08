import { useEffect, useState, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNotificationAlerts } from "@/hooks/useNotificationAlerts";
import { Button } from "@/components/ui/button";
import { getPublicErrorMessage } from "@/lib/errorUtils";
import RideCard from "./RideCard";
import RideChatSheet from "./RideChatSheet";

interface MyRidesProps {
  profileId: string | null;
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

const AUTO_CANCEL_TIMEOUT = 120000; // 120 seconds
const BID_EXPIRY_TIMEOUT = 60000; // 60 seconds for bids

const MyRides = ({ profileId }: MyRidesProps) => {
  const [rides, setRides] = useState<RideWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [chatState, setChatState] = useState<{ rideId: string; otherPersonName: string } | null>(null);
  const { toast } = useToast();
  const { triggerAlert } = useNotificationAlerts();
  const rideTimeoutRefs = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const bidTimeoutRefs = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const previousBidsRef = useRef<Set<string>>(new Set());

  const handleOpenChat = (rideId: string, otherPersonName: string) => {
    setChatState({ rideId, otherPersonName });
  };

  const handleCloseChat = () => {
    setChatState(null);
  };

  const fetchMyRides = async () => {
    if (!profileId) return;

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
        .order("created_at", { ascending: false });

      if (error) throw error;

      // Filter out expired pending bids (older than 60 seconds)
      const now = Date.now();
      const ridesWithFilteredBids = (data as unknown as RideWithDetails[]).map(ride => ({
        ...ride,
        bids: ride.bids.filter(bid => {
          if (bid.status !== 'pending') return true;
          const bidAge = now - new Date(bid.created_at).getTime();
          return bidAge < BID_EXPIRY_TIMEOUT;
        })
      }));

      setRides(ridesWithFilteredBids);
    } catch (error: any) {
      console.error("Error fetching my rides:", error);
    } finally {
      setLoading(false);
    }
  };

  // Auto-timeout for pending rides
  useEffect(() => {
    rides.forEach((ride) => {
      if (ride.status === "pending" && !rideTimeoutRefs.current.has(ride.id)) {
        const createdAt = new Date(ride.created_at).getTime();
        const now = Date.now();
        const elapsed = now - createdAt;
        const remaining = AUTO_CANCEL_TIMEOUT - elapsed;

        if (remaining <= 0) {
          // Already expired, cancel immediately
          handleAutoCancel(ride.id);
        } else {
          // Set timeout for remaining time
          const timeout = setTimeout(() => {
            handleAutoCancel(ride.id);
          }, remaining);
          rideTimeoutRefs.current.set(ride.id, timeout);
        }
      }
    });

    // Cleanup timeouts for rides that no longer exist or are not pending
    rideTimeoutRefs.current.forEach((timeout, rideId) => {
      const ride = rides.find((r) => r.id === rideId);
      if (!ride || ride.status !== "pending") {
        clearTimeout(timeout);
        rideTimeoutRefs.current.delete(rideId);
      }
    });

    return () => {
      rideTimeoutRefs.current.forEach((timeout) => clearTimeout(timeout));
    };
  }, [rides]);

  // Auto-expiry for pending bids
  useEffect(() => {
    const allBids = rides.flatMap(ride => 
      ride.bids.filter(bid => bid.status === 'pending').map(bid => ({ ...bid, rideId: ride.id }))
    );

    allBids.forEach((bid) => {
      if (!bidTimeoutRefs.current.has(bid.id)) {
        const createdAt = new Date(bid.created_at).getTime();
        const now = Date.now();
        const elapsed = now - createdAt;
        const remaining = BID_EXPIRY_TIMEOUT - elapsed;

        if (remaining <= 0) {
          // Already expired, delete immediately
          handleExpireBid(bid.id);
        } else {
          // Set timeout for remaining time
          const timeout = setTimeout(() => {
            handleExpireBid(bid.id);
          }, remaining);
          bidTimeoutRefs.current.set(bid.id, timeout);
        }
      }
    });

    // Cleanup timeouts for bids that no longer exist or are not pending
    bidTimeoutRefs.current.forEach((timeout, bidId) => {
      const bidExists = allBids.some(b => b.id === bidId);
      if (!bidExists) {
        clearTimeout(timeout);
        bidTimeoutRefs.current.delete(bidId);
      }
    });

    return () => {
      bidTimeoutRefs.current.forEach((timeout) => clearTimeout(timeout));
    };
  }, [rides]);

  const handleExpireBid = async (bidId: string) => {
    try {
      // Find the bid data before deleting
      const bidData = rides.flatMap(ride => 
        ride.bids.map(bid => ({ ...bid, passengerName: ride.passenger?.full_name }))
      ).find(b => b.id === bidId);

      if (bidData) {
        // Show notification to passenger
        toast({
          title: "Counter offer expired",
          description: `Counter offer by ${bidData.driver?.full_name || 'Driver'} of ${bidData.counter_price} PKR expired!`,
        });
      }

      // Delete the bid after showing notification
      await supabase
        .from("bids")
        .delete()
        .eq("id", bidId);

      fetchMyRides();
    } catch (error) {
      console.error("Error expiring bid:", error);
    }
  };

  const handleAutoCancel = async (rideId: string) => {
    try {
      // Delete all bids associated with this ride
      await supabase
        .from("bids")
        .delete()
        .eq("ride_id", rideId);

      await supabase
        .from("rides")
        .update({ status: "cancelled" })
        .eq("id", rideId);

      toast({
        title: "Request expired",
        description: "Your ride request has been automatically cancelled",
      });

      fetchMyRides();
    } catch (error) {
      console.error("Error auto-cancelling ride:", error);
    }
  };

  const handleCancelRide = async (rideId: string) => {
    setCancelling(rideId);
    try {
      // Delete all bids associated with this ride
      await supabase
        .from("bids")
        .delete()
        .eq("ride_id", rideId);

      const { error } = await supabase
        .from("rides")
        .update({ status: "cancelled" })
        .eq("id", rideId);

      if (error) throw error;

      toast({
        title: "Ride cancelled",
        description: "Your ride request has been cancelled",
      });

      fetchMyRides();
    } catch (error: any) {
      console.error("Cancel ride error:", error);
      toast({
        title: "Error",
        description: getPublicErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      setCancelling(null);
    }
  };

  useEffect(() => {
    fetchMyRides();

    // Subscribe to realtime updates
    const ridesChannel = supabase
      .channel("my-rides-realtime")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "rides",
        },
        (payload) => {
          const updatedRide = payload.new as { id: string; status: string; passenger_id: string; dropoff: string };
          // Check if this ride belongs to the current user and was just completed
          if (updatedRide.passenger_id === profileId && updatedRide.status === "completed") {
            triggerAlert("complete");
            toast({
              title: "Ride Completed! 🎉",
              description: `Your ride to ${updatedRide.dropoff} has been marked as completed.`,
            });
          }
          fetchMyRides();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "rides",
        },
        () => {
          fetchMyRides();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "rides",
        },
        () => {
          fetchMyRides();
        }
      )
      .subscribe();

    const bidsChannel = supabase
      .channel("bids-realtime")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "bids",
        },
        (payload) => {
          const newBid = payload.new as { id: string };
          if (newBid && !previousBidsRef.current.has(newBid.id)) {
            previousBidsRef.current.add(newBid.id);
            triggerAlert("bid");
          }
          fetchMyRides();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "bids",
        },
        () => {
          fetchMyRides();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "bids",
        },
        () => {
          fetchMyRides();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ridesChannel);
      supabase.removeChannel(bidsChannel);
    };
  }, [profileId]);

  const handleAcceptBid = async (bidId: string, rideId: string, driverId: string) => {
    try {
      // Get bid price
      const { data: bidData } = await supabase
        .from("bids")
        .select("counter_price")
        .eq("id", bidId)
        .single();

      // Update bid status
      await supabase
        .from("bids")
        .update({ status: "accepted" })
        .eq("id", bidId);

      // Decline other bids for this ride
      await supabase
        .from("bids")
        .update({ status: "declined" })
        .eq("ride_id", rideId)
        .neq("id", bidId);

      // Update ride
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

      // Send push notification to driver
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

      fetchMyRides();
    } catch (error: any) {
      console.error("Accept bid error:", error);
      toast({
        title: "Error",
        description: getPublicErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  const handleDeclineBid = async (bidId: string) => {
    try {
      await supabase
        .from("bids")
        .update({ status: "declined" })
        .eq("id", bidId);

      toast({
        title: "Bid declined",
      });

      fetchMyRides();
    } catch (error: any) {
      console.error("Decline bid error:", error);
      toast({
        title: "Error",
        description: getPublicErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  const handlePassengerCounter = async (rideId: string, price: number) => {
    try {
      // Update the ride's offered_price to reflect passenger's counter
      const { error } = await supabase
        .from("rides")
        .update({ offered_price: price })
        .eq("id", rideId);

      if (error) throw error;

      // Decline all existing pending bids (new negotiation round)
      await supabase
        .from("bids")
        .update({ status: "countered" })
        .eq("ride_id", rideId)
        .eq("status", "pending");

      // Set status back to pending so drivers can see and respond
      await supabase
        .from("rides")
        .update({ status: "pending" })
        .eq("id", rideId);

      toast({
        title: "Counter offer sent!",
        description: `Your offer of ${price} PKR has been sent to drivers`,
      });

      fetchMyRides();
    } catch (error: any) {
      console.error("Counter offer error:", error);
      toast({
        title: "Error",
        description: getPublicErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 mt-6">
        <div className="h-24 bg-muted rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (rides.length === 0) {
    return null;
  }

  return (
    <div className="mt-6 space-y-4">
      <h2 className="text-lg font-bold text-foreground">Your Rides</h2>
      {rides.map((ride) => (
        <div key={ride.id} className="space-y-2">
          <RideCard
            ride={ride}
            isDriverView={false}
            bids={ride.bids}
            currentProfileId={profileId || undefined}
            onAcceptBid={handleAcceptBid}
            onDeclineBid={handleDeclineBid}
            onPassengerCounter={handlePassengerCounter}
            onOpenChat={handleOpenChat}
          />
          {ride.status !== "accepted" && (
            <Button
              onClick={() => handleCancelRide(ride.id)}
              disabled={cancelling === ride.id}
              variant="destructive"
              className="w-full rounded-xl h-10"
            >
              {cancelling === ride.id ? "Cancelling..." : "Cancel Request"}
            </Button>
          )}
        </div>
      ))}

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

export default MyRides;
