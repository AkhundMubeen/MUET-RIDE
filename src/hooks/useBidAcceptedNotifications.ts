import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNotificationAlerts } from "@/hooks/useNotificationAlerts";

type UpdatedBid = {
  id: string;
  driver_id?: string;
  status?: string;
  ride_id?: string;
  counter_price?: number;
};

export function useBidAcceptedNotifications(profileId: string | null) {
  const { toast } = useToast();
  const { triggerAlert } = useNotificationAlerts();

  useEffect(() => {
    if (!profileId) return;

    const currentProfileId = profileId;

    const channel = supabase
      .channel(`bid-accepted-${currentProfileId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "bids",
        },
        async (payload) => {
          const updatedBid = payload.new as UpdatedBid | null;
          const oldBid = payload.old as UpdatedBid | null;

          // Only notify if this is the driver's bid and it just got accepted
          if (
            !updatedBid ||
            updatedBid.driver_id !== currentProfileId ||
            updatedBid.status !== "accepted" ||
            oldBid?.status === "accepted"
          )
            return;

          const passengerNameFallback = "Passenger";
          let passengerName = passengerNameFallback;
          let dropoff = "";

          if (updatedBid.ride_id) {
            const { data: rideData } = await supabase
              .from("rides")
              .select(
                `
                dropoff,
                passenger:profiles!rides_passenger_id_fkey (
                  full_name
                )
              `
              )
              .eq("id", updatedBid.ride_id)
              .maybeSingle();

            passengerName = rideData?.passenger?.full_name || passengerNameFallback;
            dropoff = rideData?.dropoff || "";
          }

          triggerAlert("accept");
          toast({
            title: "Bid accepted!",
            description: `${passengerName} accepted your offer of ${updatedBid.counter_price} PKR for ride to ${dropoff}`,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profileId, toast, triggerAlert]);
}
