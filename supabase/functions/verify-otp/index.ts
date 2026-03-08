import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Hash the OTP for comparison
async function hashOTP(otp: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(otp + "muet-drive-salt");
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email, otp, userData, password, userExists: existingUserFlag, action = "signup" } = await req.json();

    if (!email || !otp) {
      throw new Error("Email and OTP are required");
    }

    // Password is only required for signup and reset actions
    if (action !== "delete" && (!password || password.length < 6)) {
      throw new Error("Password must be at least 6 characters");
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    console.log(`Verifying OTP for ${email}, action: ${action}`);

    // Get stored OTP
    const { data: otpRecord, error: fetchError } = await supabase
      .from("email_otps")
      .select("*")
      .eq("email", email)
      .maybeSingle();

    if (fetchError) {
      console.error("Database fetch error:", fetchError);
      throw new Error("Failed to verify OTP");
    }

    if (!otpRecord) {
      return new Response(
        JSON.stringify({ error: "No verification code found. Please request a new one." }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Check if expired
    if (new Date(otpRecord.expires_at) < new Date()) {
      // Clean up expired OTP
      await supabase.from("email_otps").delete().eq("email", email);
      return new Response(
        JSON.stringify({ error: "Verification code has expired. Please request a new one." }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // 3-Strike Rule: Check attempts (max 3)
    if (otpRecord.attempts >= 3) {
      // Delete the OTP record to invalidate it
      await supabase.from("email_otps").delete().eq("email", email);
      console.log(`OTP invalidated for ${email} due to too many failed attempts`);
      return new Response(
        JSON.stringify({ error: "Code expired due to too many failed attempts. Request a new one." }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Verify OTP
    const otpHash = await hashOTP(otp);
    
    if (otpHash !== otpRecord.otp_hash) {
      // Increment attempts
      const newAttempts = otpRecord.attempts + 1;
      const attemptsRemaining = 3 - newAttempts;
      
      await supabase
        .from("email_otps")
        .update({ attempts: newAttempts })
        .eq("email", email);
      
      console.log(`Invalid OTP attempt for ${email}. Attempts: ${newAttempts}/3`);
      
      if (attemptsRemaining <= 0) {
        // Delete the OTP record after 3 failed attempts
        await supabase.from("email_otps").delete().eq("email", email);
        return new Response(
          JSON.stringify({ error: "Code expired due to too many failed attempts. Request a new one." }),
          { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }
      
      return new Response(
        JSON.stringify({ error: `Invalid verification code. ${attemptsRemaining} attempt${attemptsRemaining > 1 ? 's' : ''} remaining.` }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    console.log("OTP verified successfully for:", email);

    // Check if user already exists
    const { data: existingUsers } = await supabase.auth.admin.listUsers();
    const existingUser = existingUsers?.users?.find(u => u.email === email);

    // Handle password reset action
    if (action === "reset") {
      if (!existingUser) {
        throw new Error("No account found with this email address.");
      }

      console.log("Resetting password for:", email);
      
      const { error: updateError } = await supabase.auth.admin.updateUserById(
        existingUser.id,
        { password: password }
      );

      if (updateError) {
        console.error("Failed to reset password:", updateError);
        throw new Error("Failed to reset password: " + updateError.message);
      }

      // Clean up OTP and reset request_count
      await supabase.from("email_otps").delete().eq("email", email);

      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "Password reset successfully. Please sign in.",
          passwordReset: true
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Handle account deletion action
    if (action === "delete") {
      if (!existingUser) {
        throw new Error("No account found with this email address.");
      }

      console.log("Deleting account for:", email);

      // Get the profile ID first
      const { data: profileData } = await supabase
        .from("profiles")
        .select("id")
        .eq("user_id", existingUser.id)
        .maybeSingle();

      if (profileData) {
        const profileId = profileData.id;

        // Delete all related data in order (respecting foreign key constraints)
        console.log("Deleting bids for profile:", profileId);
        await supabase.from("bids").delete().eq("driver_id", profileId);

        console.log("Deleting ride_chat for profile:", profileId);
        await supabase.from("ride_chat").delete().eq("sender_id", profileId);

        console.log("Deleting message_reactions for profile:", profileId);
        await supabase.from("message_reactions").delete().eq("user_id", profileId);

        console.log("Deleting ride_chat_reactions for profile:", profileId);
        await supabase.from("ride_chat_reactions").delete().eq("user_id", profileId);

        console.log("Deleting global_messages for profile:", profileId);
        await supabase.from("global_messages").delete().eq("user_id", profileId);

        console.log("Deleting driver_locations for profile:", profileId);
        await supabase.from("driver_locations").delete().eq("driver_id", profileId);

        // Delete rides where user is passenger
        console.log("Deleting rides as passenger for profile:", profileId);
        await supabase.from("rides").delete().eq("passenger_id", profileId);

        // Update rides where user is driver (set driver_id to null)
        console.log("Clearing driver_id from rides for profile:", profileId);
        await supabase.from("rides").update({ driver_id: null, status: "pending" }).eq("driver_id", profileId);

        // Delete the profile
        console.log("Deleting profile:", profileId);
        await supabase.from("profiles").delete().eq("id", profileId);
      }

      // Clean up OTP
      await supabase.from("email_otps").delete().eq("email", email);

      // Finally, delete the auth user
      console.log("Deleting auth user:", existingUser.id);
      const { error: deleteError } = await supabase.auth.admin.deleteUser(existingUser.id);

      if (deleteError) {
        console.error("Failed to delete user:", deleteError);
        throw new Error("Failed to delete account: " + deleteError.message);
      }

      console.log("Account deleted successfully for:", email);

      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "Account deleted successfully.",
          accountDeleted: true
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Signup flow - check if user exists
    if (existingUser) {
      console.log("User exists, updating password for:", email);
      
      // User exists - update their password
      const { error: updateError } = await supabase.auth.admin.updateUserById(
        existingUser.id,
        { 
          password: password,
          email_confirm: true 
        }
      );

      if (updateError) {
        console.error("Failed to update user password:", updateError);
        throw new Error("Failed to update account: " + updateError.message);
      }

      // Clean up OTP
      await supabase.from("email_otps").delete().eq("email", email);

      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "Password updated successfully. Please sign in.",
          userExists: true,
          passwordUpdated: true
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // OTP is valid - create the user account with the provided password
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password: password,
      email_confirm: true,
      user_metadata: userData || {},
    });

    if (authError) {
      console.error("Auth error:", authError);
      throw new Error("Failed to create account: " + authError.message);
    }

    // Clean up OTP after successful verification
    await supabase.from("email_otps").delete().eq("email", email);

    console.log("User created successfully:", authData.user?.id);

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: "Account created successfully",
        userId: authData.user?.id 
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error in verify-otp:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
