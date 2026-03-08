import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

const LAST_SEEN_KEY = "chat_last_seen";

export const useUnseenMessages = () => {
  const [unseenCount, setUnseenCount] = useState(0);

  const getLastSeen = (): string => {
    return localStorage.getItem(LAST_SEEN_KEY) || new Date(0).toISOString();
  };

  const markAsSeen = () => {
    localStorage.setItem(LAST_SEEN_KEY, new Date().toISOString());
    setUnseenCount(0);
  };

  const fetchUnseenCount = async () => {
    const lastSeen = getLastSeen();
    
    const { count, error } = await supabase
      .from("global_messages")
      .select("*", { count: "exact", head: true })
      .gt("created_at", lastSeen);

    if (!error && count !== null) {
      setUnseenCount(count);
    }
  };

  useEffect(() => {
    fetchUnseenCount();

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
          setUnseenCount((prev) => prev + 1);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return { unseenCount, markAsSeen };
};
