import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

const LAST_SEEN_KEY = "chat_last_seen";

const CHAT_SEEN = "muet:chat-seen";
export function markLoungeSeen() {
  localStorage.setItem(LAST_SEEN_KEY, new Date().toISOString());
  window.dispatchEvent(new Event(CHAT_SEEN));
}

export const useUnseenMessages = () => {
  const [unseenCount, setUnseenCount] = useState(0);

  const getLastSeen = useCallback((): string => {
    return localStorage.getItem(LAST_SEEN_KEY) || new Date(0).toISOString();
  }, []);

  const fetchUnseenCount = useCallback(async () => {
    const lastSeen = getLastSeen();
    
    const { count, error } = await supabase
      .from("global_messages")
      .select("*", { count: "exact", head: true })
      .gt("created_at", lastSeen);

    if (!error && count !== null) {
      setUnseenCount(count);
    }
  }, [getLastSeen]);

  useEffect(() => {
    fetchUnseenCount();
    const reset = () => setUnseenCount(0);
    window.addEventListener(CHAT_SEEN, reset);

    // Subscribe to new messages
    const channel = supabase
      .channel("unseen-messages")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "global_messages",
        },
        () => {
          if (window.location.pathname !== "/chat") setUnseenCount((prev) => prev + 1);
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener(CHAT_SEEN, reset);
      supabase.removeChannel(channel);
    };
  }, [fetchUnseenCount]);

  return { unseenCount };
};
