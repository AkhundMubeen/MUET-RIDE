import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const GMAIL_USER = Deno.env.get("GMAIL_USER");
const GMAIL_PASS = Deno.env.get("GMAIL_PASS");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Generate a random 6-digit OTP
function generateOTP(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Hash the OTP for storage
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
    const { email, action = "signup" } = await req.json();
    
    if (!email) {
      throw new Error("Email is required");
    }

    if (!GMAIL_USER || !GMAIL_PASS) {
      throw new Error("Gmail credentials not configured");
    }

    console.log(`Generating OTP for ${email}, action: ${action}`);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Check existing OTP record for rate limiting
    const { data: existingOtp } = await supabase
      .from("email_otps")
      .select("*")
      .eq("email", email)
      .maybeSingle();

    // Check if user is blocked (rate limited)
    if (existingOtp?.blocked_until) {
      const blockedUntil = new Date(existingOtp.blocked_until);
      if (blockedUntil > new Date()) {
        const minutesLeft = Math.ceil((blockedUntil.getTime() - Date.now()) / 60000);
        console.log(`User ${email} is rate limited for ${minutesLeft} more minutes`);
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: `Too many requests. Try again in ${minutesLeft} minute${minutesLeft > 1 ? 's' : ''}.`,
            rateLimited: true
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          }
        );
      }
    }

    // Check request count (max 2 requests before 10-minute block)
    let newRequestCount = 1;
    let shouldBlock = false;
    
    if (existingOtp) {
      // If the previous OTP was created within the last 10 minutes, increment counter
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
      const otpCreatedAt = new Date(existingOtp.created_at);
      
      if (otpCreatedAt > tenMinutesAgo) {
        newRequestCount = (existingOtp.request_count || 0) + 1;
        
        // If this is the 3rd request within 10 minutes, block for 10 minutes
        if (newRequestCount >= 3) {
          shouldBlock = true;
          const blockUntil = new Date(Date.now() + 10 * 60 * 1000);
          
          await supabase
            .from("email_otps")
            .update({ 
              blocked_until: blockUntil.toISOString(),
              request_count: newRequestCount
            })
            .eq("email", email);
          
          console.log(`Rate limiting ${email} until ${blockUntil.toISOString()}`);
          return new Response(
            JSON.stringify({ 
              success: false, 
              error: "Too many requests. Try again in 10 minutes.",
              rateLimited: true
            }),
            {
              status: 200,
              headers: { "Content-Type": "application/json", ...corsHeaders },
            }
          );
        }
      } else {
        // Reset counter if last request was more than 10 minutes ago
        newRequestCount = 1;
      }
    }

    // Check if user already exists in auth system
    const { data: existingUsers } = await supabase.auth.admin.listUsers();
    const existingUser = existingUsers?.users?.find(u => u.email === email);
    
    let userExists = false;
    let userConfirmed = false;
    
    if (existingUser) {
      userExists = true;
      userConfirmed = !!existingUser.email_confirmed_at;
      console.log(`User exists: ${userExists}, confirmed: ${userConfirmed}`);
    }

    // Handle based on action type
    if (action === "reset") {
      // Password Reset Flow
      if (!existingUser) {
        console.log("Password reset requested but user not found.");
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: "No account found with this email address."
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          }
        );
      }
      // User exists - proceed to send OTP for password reset
      console.log("User found. Sending OTP for password reset.");
    } else if (action === "delete") {
      // Account Deletion Flow
      if (!existingUser) {
        console.log("Account deletion requested but user not found.");
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: "No account found with this email address."
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          }
        );
      }
      // User exists - proceed to send OTP for account deletion
      console.log("User found. Sending OTP for account deletion.");
    } else {
      // Signup Flow
      if (userConfirmed) {
        console.log("User is already verified. Not sending OTP for signup.");
        return new Response(
          JSON.stringify({ 
            success: false, 
            userExists: true,
            userConfirmed: true,
            message: "Account already exists. Please log in."
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          }
        );
      }
      // Case B: User exists but unverified - proceed to send OTP
      // Case C: New user - proceed to send OTP
      if (userExists) {
        console.log("User exists but unverified. Proceeding to send OTP.");
      }
    }

    // Generate OTP
    const otp = generateOTP();
    const otpHash = await hashOTP(otp);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry

    // Store OTP in database (upsert to overwrite/invalidate any previous OTP)
    const { error: dbError } = await supabase
      .from("email_otps")
      .upsert({
        email,
        otp_hash: otpHash,
        expires_at: expiresAt.toISOString(),
        attempts: 0,
        request_count: newRequestCount,
        blocked_until: null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "email" });

    if (dbError) {
      console.error("Database error:", dbError);
      throw new Error("Failed to store OTP");
    }

    // Send email with OTP via Gmail SMTP
    console.log("Sending email via Gmail to:", email);

    const client = new SMTPClient({
      connection: {
        hostname: "smtp.gmail.com",
        port: 465,
        tls: true,
        auth: {
          username: GMAIL_USER,
          password: GMAIL_PASS,
        },
      },
    });

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f5f5f5; margin: 0; padding: 20px;">
  <div style="max-width: 400px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; padding: 40px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
    <div style="text-align: center; margin-bottom: 30px;">
      <h1 style="color: #1a1a1a; font-size: 24px; margin: 0;">MUET Drive</h1>
    </div>
    
    <p style="color: #333; font-size: 18px; text-align: center; margin-bottom: 24px;">
      <strong>Verification Code: ${otp}</strong>
    </p>
    
    <p style="color: #666; font-size: 14px; text-align: center;">
      Enter this code in the MUET Drive app. This code expires in 10 minutes.
    </p>
  </div>
</body>
</html>
    `;

    await client.send({
      from: GMAIL_USER,
      to: email,
      subject: "MUET Drive Verification Code",
      html: htmlContent,
    });

    await client.close();

    console.log("Email sent successfully via Gmail");

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: "OTP sent successfully",
        userExists,
        userConfirmed
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error in send-otp-email:", error);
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
