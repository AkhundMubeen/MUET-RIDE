import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

export const usePresenceHeartbeat = (profileId: string | null, isDriverMode: boolean) => {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!profileId) return;

    const updatePresence = async () => {
      await supabase
        .from("profiles")
        .update({
          last_seen: new Date().toISOString(),
          is_driver_mode: isDriverMode,
        })
        .eq("id", profileId);
    };

    // Update immediately
    updatePresence();

    // Then update every 60 seconds
    intervalRef.current = setInterval(updatePresence, 60000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [profileId, isDriverMode]);
};
