import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function usePresenceHeartbeat(profileId: string | null) {
  useEffect(() => {
    if (!profileId) return;
    const heartbeat = async () => {
      if (document.visibilityState !== "visible") return;
      await supabase.from("profiles").update({last_seen:new Date().toISOString()}).eq("id",profileId);
    };
    void heartbeat();
    const interval = window.setInterval(heartbeat,60_000);
    document.addEventListener("visibilitychange",heartbeat);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange",heartbeat);
    };
  },[profileId]);
}
