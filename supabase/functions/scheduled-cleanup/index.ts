import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const results: Record<string, unknown> = {};

    // 1. Auto-complete orphaned rides stuck in 'accepted' for 30+ minutes
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: orphanedRides, error: ridesErr } = await supabase
      .from("rides")
      .select("id, driver_id, passenger_id, dropoff")
      .eq("status", "accepted")
      .lt("created_at", thirtyMinAgo);

    if (ridesErr) throw ridesErr;

    let completedCount = 0;
    for (const ride of orphanedRides || []) {
      // Mark as completed
      await supabase
        .from("rides")
        .update({ status: "completed" })
        .eq("id", ride.id);

      // Cleanup associated data
      await supabase.from("bids").delete().eq("ride_id", ride.id);
      await supabase.from("ride_chat").delete().eq("ride_id", ride.id);
      await supabase.from("driver_locations").delete().eq("ride_id", ride.id);
      completedCount++;
    }
    results.orphaned_rides_completed = completedCount;

    // 2. Delete expired bids (older than 60 seconds, still 'pending')
    const sixtySecsAgo = new Date(Date.now() - 60 * 1000).toISOString();
    const { count: expiredBids } = await supabase
      .from("bids")
      .delete()
      .eq("status", "pending")
      .lt("created_at", sixtySecsAgo)
      .select("id", { count: "exact", head: true });
    results.expired_bids_deleted = expiredBids ?? 0;

    // 3. Delete old lounge messages (older than 15 days) and their reactions
    const fifteenDaysAgo = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();

    // First get old message IDs to delete reactions
    const { data: oldMessages } = await supabase
      .from("global_messages")
      .select("id")
      .lt("created_at", fifteenDaysAgo);

    if (oldMessages && oldMessages.length > 0) {
      const oldIds = oldMessages.map((m) => m.id);
      await supabase
        .from("message_reactions")
        .delete()
        .in("message_id", oldIds);
    }

    const { count: oldMsgCount } = await supabase
      .from("global_messages")
      .delete()
      .lt("created_at", fifteenDaysAgo)
      .select("id", { count: "exact", head: true });
    results.old_lounge_messages_deleted = oldMsgCount ?? 0;

    // 4. Delete expired OTP records (expires_at in the past)
    const now = new Date().toISOString();
    const { count: expiredOtps } = await supabase
      .from("email_otps")
      .delete()
      .lt("expires_at", now)
      .select("email", { count: "exact", head: true });
    results.expired_otps_deleted = expiredOtps ?? 0;

    console.log("Cleanup results:", results);

    return new Response(JSON.stringify({ success: true, results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Cleanup error:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
