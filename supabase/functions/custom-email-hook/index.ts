import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

// Custom email hook uses a shared secret for internal Supabase auth service calls
const HOOK_SECRET = Deno.env.get("SUPABASE_HOOK_SECRET");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface EmailPayload {
  user: {
    email: string;
    user_metadata?: {
      full_name?: string;
    };
  };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: string;
  };
}

// Sanitize user input to prevent XSS in HTML emails
function sanitizeForHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Validate email format
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 255;
}

// Validate token format (alphanumeric, reasonable length)
function isValidToken(token: string): boolean {
  return /^[a-zA-Z0-9]{4,10}$/.test(token);
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // For custom email hooks called by Supabase, we can validate using a shared secret
    // This is optional but recommended for additional security
    const authHeader = req.headers.get("Authorization");
    
    // If HOOK_SECRET is configured, validate it
    if (HOOK_SECRET && authHeader) {
      const providedSecret = authHeader.replace("Bearer ", "");
      if (providedSecret !== HOOK_SECRET) {
        console.error("Invalid hook secret provided");
        return new Response(
          JSON.stringify({ error: "Unauthorized" }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    const payload: EmailPayload = await req.json();
    
    // Validate required fields exist
    if (!payload?.user?.email || !payload?.email_data?.token || !payload?.email_data?.email_action_type) {
      console.error("Missing required payload fields");
      return new Response(
        JSON.stringify({ error: "Invalid payload" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { user, email_data } = payload;
    const { token, email_action_type } = email_data;

    // Validate email format
    if (!isValidEmail(user.email)) {
      console.error("Invalid email format:", user.email);
      return new Response(
        JSON.stringify({ error: "Invalid email format" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate token format
    if (!isValidToken(token)) {
      console.error("Invalid token format");
      return new Response(
        JSON.stringify({ error: "Invalid token format" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate email action type
    const validActionTypes = ["signup", "email_change", "recovery", "invite", "magic_link"];
    if (!validActionTypes.includes(email_action_type)) {
      console.error("Invalid email action type:", email_action_type);
      return new Response(
        JSON.stringify({ error: "Invalid email action type" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Sanitize user-provided name to prevent XSS
    const rawName = user.user_metadata?.full_name || "Student";
    const userName = sanitizeForHtml(rawName.substring(0, 100)); // Limit length and sanitize
    const sanitizedToken = sanitizeForHtml(token);

    console.log("Processing email hook for action:", email_action_type, "to:", user.email);

    let subject = "";
    let htmlContent = "";

    if (email_action_type === "signup" || email_action_type === "email_change") {
      subject = "Your MUET Drive Verification Code";
      htmlContent = `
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
              <p style="color: #666; font-size: 14px; margin-top: 8px;">Email Verification</p>
            </div>
            
            <p style="color: #333; font-size: 16px; margin-bottom: 24px;">
              Hi ${userName},
            </p>
            
            <p style="color: #333; font-size: 16px; margin-bottom: 24px;">
              Your verification code is:
            </p>
            
            <div style="background-color: #f8f9fa; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 24px;">
              <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #1a1a1a;">${sanitizedToken}</span>
            </div>
            
            <p style="color: #666; font-size: 14px; margin-bottom: 24px;">
              Enter this code in the app to verify your email address. This code will expire in 24 hours.
            </p>
            
            <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
            
            <p style="color: #999; font-size: 12px; text-align: center;">
              If you didn't create an account with MUET Drive, you can safely ignore this email.
            </p>
          </div>
        </body>
        </html>
      `;
    } else if (email_action_type === "recovery") {
      subject = "Reset Your MUET Drive Password";
      htmlContent = `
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
              <p style="color: #666; font-size: 14px; margin-top: 8px;">Password Reset</p>
            </div>
            
            <p style="color: #333; font-size: 16px; margin-bottom: 24px;">
              Your password reset code is:
            </p>
            
            <div style="background-color: #f8f9fa; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 24px;">
              <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #1a1a1a;">${sanitizedToken}</span>
            </div>
            
            <p style="color: #666; font-size: 14px; margin-bottom: 24px;">
              Enter this code to reset your password. This code will expire in 24 hours.
            </p>
            
            <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
            
            <p style="color: #999; font-size: 12px; text-align: center;">
              If you didn't request a password reset, you can safely ignore this email.
            </p>
          </div>
        </body>
        </html>
      `;
    } else {
      // For other email types, use a generic template
      subject = "MUET Drive Notification";
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
        </head>
        <body style="font-family: Arial, sans-serif; padding: 20px;">
          <h1>MUET Drive</h1>
          <p>Your code: <strong>${sanitizedToken}</strong></p>
        </body>
        </html>
      `;
    }

    // Send email using Resend API directly via fetch
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "MUET Drive <onboarding@resend.dev>",
        to: [user.email],
        subject: subject,
        html: htmlContent,
      }),
    });

    const emailResult = await emailResponse.json();
    
    if (!emailResponse.ok) {
      console.error("Resend API error:", emailResult);
      throw new Error("Failed to send email");
    }

    console.log("Email sent successfully to:", user.email);

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error in custom-email-hook:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
