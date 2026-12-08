import { supabase } from "@/integrations/supabase/client";

export async function acceptBid(rideId: string, bidId: string) {
  const { data, error } = await supabase.rpc("accept_ride_bid", {
    p_ride_id: rideId,
    p_bid_id: bidId,
  });
  if (error) throw error;
  const result = data as { success?: boolean; error?: string } | null;
  if (!result?.success) {
    throw new Error(result?.error || "This bid is no longer available.");
  }
}
export async function reviseOffer(rideId: string, price: number) {
  const { data, error } = await supabase.rpc("revise_ride_offer", {
    p_ride_id: rideId,
    p_price: price,
  });
  if (error) throw error;
  if (!data) throw new Error("This ride is no longer open for offers.");
}
export async function cancelRide(rideId: string) {
  const { data, error } = await supabase.rpc("cancel_open_ride", {
    p_ride_id: rideId,
  });
  if (error) throw error;
  if (!data) throw new Error("This ride is no longer open for cancellation.");
}
