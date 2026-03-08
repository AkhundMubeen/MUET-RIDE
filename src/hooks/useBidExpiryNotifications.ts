import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNotificationAlerts } from "@/hooks/useNotificationAlerts";

type DeletedBid = {
  id: string;
  driver_id?: string;
  counter_price?: number;
  ride_id?: string;
};

export function useBidExpiryNotifications(profileId: string | null) {
  const { toast } = useToast();
  const { triggerAlert } = useNotificationAlerts();

  useEffect(() => {
    if (!profileId) return;

    const currentProfileId = profileId;

    const channel = supabase
      .channel(`bid-expiry-${currentProfileId}`)
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "bids",
        },
        async (payload) => {
          const deletedBid = payload.old as DeletedBid | null;

          if (!deletedBid || deletedBid.driver_id !== currentProfileId) return;

          const passengerNameFallback = "Passenger";
          let passengerName = passengerNameFallback;
          let rideStatus = "";
          let dropoff = "";

          if (deletedBid.ride_id) {
            const { data: rideData } = await supabase
              .from("rides")
              .select(
                `
                status,
                dropoff,
                passenger:profiles!rides_passenger_id_fkey (
                  full_name
                )
              `
              )
              .eq("id", deletedBid.ride_id)
              .maybeSingle();

            passengerName = rideData?.passenger?.full_name || passengerNameFallback;
            rideStatus = rideData?.status || "";
            dropoff = rideData?.dropoff || "";
          }

          // Check if ride was cancelled
          if (rideStatus === "cancelled") {
            triggerAlert("cancel");
            toast({
              title: "Ride cancelled",
              description: `${passengerName} cancelled their ride to ${dropoff}`,
              variant: "destructive",
            });
          } else {
            // Bid expired normally
            toast({
              title: "Counter offer expired",
              description: `Your counter-offer to ${passengerName} of ${deletedBid.counter_price} PKR expired!`,
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profileId, toast, triggerAlert]);
}
