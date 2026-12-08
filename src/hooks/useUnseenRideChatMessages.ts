import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

const LAST_SEEN_KEY_PREFIX = "ride_chat_last_seen_";

export const useUnseenRideChatMessages = (rideId: string | undefined, currentProfileId: string | undefined) => {
  const [unseenCount, setUnseenCount] = useState(0);
  const isChatOpenRef = useRef(false);

  const getLastSeen = useCallback((): string => {
    if (!rideId) return new Date(0).toISOString();
    return localStorage.getItem(`${LAST_SEEN_KEY_PREFIX}${rideId}`) || new Date(0).toISOString();
  }, [rideId]);

  const markAsSeen = useCallback(() => {
    if (!rideId) return;
    localStorage.setItem(`${LAST_SEEN_KEY_PREFIX}${rideId}`, new Date().toISOString());
    setUnseenCount(0);
    isChatOpenRef.current = true;
  }, [rideId]);

  const markAsClosed = useCallback(() => {
    isChatOpenRef.current = false;
  }, []);

  const fetchUnseenCount = useCallback(async () => {
    if (!rideId || !currentProfileId) return;
    
    const lastSeen = getLastSeen();
    
    const { count, error } = await supabase
      .from("ride_chat")
      .select("*", { count: "exact", head: true })
      .eq("ride_id", rideId)
      .neq("sender_id", currentProfileId)
      .gt("created_at", lastSeen);

    if (!error && count !== null) {
      setUnseenCount(count);
    }
  }, [rideId, currentProfileId, getLastSeen]);

  useEffect(() => {
    if (!rideId || !currentProfileId) {
      setUnseenCount(0);
      return;
    }

    fetchUnseenCount();

    // Subscribe to new messages for this ride
    const channel = supabase
      .channel(`unseen-ride-chat-${rideId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "ride_chat",
          filter: `ride_id=eq.${rideId}`,
        },
        (payload) => {
          // Only increment if the message is from someone else AND chat is not open
          if (payload.new && (payload.new as { sender_id: string }).sender_id !== currentProfileId) {
            if (!isChatOpenRef.current) {
              setUnseenCount((prev) => prev + 1);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [rideId, currentProfileId, fetchUnseenCount]);

  return { unseenCount, markAsSeen, markAsClosed };
};
