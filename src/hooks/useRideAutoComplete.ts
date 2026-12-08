import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

const AUTO_COMPLETE_TIMEOUT = 30 * 60 * 1000; // 30 minutes

interface UseRideAutoCompleteProps {
  rideId: string | null;
  rideStatus: string | null;
  rideCreatedAt: string | null;
  isDriver: boolean;
  driverProfileId: string | null;
  onComplete?: () => void;
}

export const useRideAutoComplete = ({
  rideId,
  rideStatus,
  rideCreatedAt,
  isDriver,
  driverProfileId,
  onComplete,
}: UseRideAutoCompleteProps) => {
  const { toast } = useToast();
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // THE SPAM GUARD: Remembers if we already handled this ride ID in this session
  const hasNotifiedRef = useRef<string | null>(null);

  useEffect(() => {
    // Only run for accepted rides
    if (!rideId || rideStatus !== "accepted" || !rideCreatedAt) {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      // Reset the guard if the ride is gone or finished
      if (rideStatus !== "accepted") {
        hasNotifiedRef.current = null;
      }
      return;
    }

    const createdAt = new Date(rideCreatedAt).getTime();
    const now = Date.now();
    const elapsed = now - createdAt;
    const remaining = AUTO_COMPLETE_TIMEOUT - elapsed;

    // If already expired, complete immediately
    if (remaining <= 0) {
      handleAutoComplete();
      return;
    }

    // Set timeout for auto-completion
    timeoutRef.current = setTimeout(() => {
      handleAutoComplete();
    }, remaining);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };

    async function handleAutoComplete() {
      // 1. BLOCK THE SPAM: If we've already tried to complete this ID, stop here.
      if (!rideId || hasNotifiedRef.current === rideId) return;
      
      // Mark as "In Progress" so the next loop doesn't trigger
      hasNotifiedRef.current = rideId;

      // Only drivers with a valid profile ID are allowed to complete rides
      if (!isDriver || !driverProfileId) {
        hasNotifiedRef.current = null;
        return;
      }

      try {
        const { data, error } = await supabase.rpc("complete_ride", {
          p_ride_id: rideId,
          p_driver_id: driverProfileId,
        });

        if (error) throw error;

        const result = data as { success: boolean; error?: string } | null;

        if (!result?.success) {
          throw new Error(result?.error || "Ride is not active or cannot be completed");
        }

        toast({
          title: "Ride auto-completed",
          description: isDriver 
            ? "The ride was automatically completed after 30 minutes" 
            : "Your ride was automatically completed after 30 minutes",
        });

        onComplete?.();
      } catch (error) {
        console.error("Error auto-completing ride:", error);
        // If it failed, allow one more try later by clearing the guard
        hasNotifiedRef.current = null;
      }
    }
  }, [rideId, rideStatus, rideCreatedAt, isDriver, driverProfileId, toast, onComplete]);
};
