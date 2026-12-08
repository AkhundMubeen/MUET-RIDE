import { createClient } from "npm:@supabase/supabase-js@2.98.0";
import type { OtpServices } from "./otp.ts";

export function services(mail: OtpServices["mail"]): OtpServices {
  const url = Deno.env.get("SUPABASE_URL")!,
    key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  async function rpc(name: string, args: Record<string, unknown>) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }
  return {
    secret: Deno.env.get("OTP_HMAC_SECRET") || key,
    mail,
    async caller(req, email) {
      const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)
        ?.[1];
      if (!token) return null;
      const { data, error } = await db.auth.getUser(token);
      return !error && data.user?.email?.trim().toLowerCase() === email
        ? data.user.id
        : null;
    },
    reserve: (email) => rpc("reserve_ride_otp", { p_email: email }),
    finish: (email, ticket, action, subject, digest) =>
      rpc("finish_ride_otp", {
        p_email: email,
        p_ticket: ticket,
        p_action: action,
        p_subject: subject,
        p_digest: digest,
      }),
    consume: (email, action, digest) =>
      rpc("consume_ride_otp", {
        p_email: email,
        p_action: action,
        p_digest: digest,
      }),
    async signup(email, password, profile) {
      const { error } = await db.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: profile,
      });
      if (error) throw error;
    },
    async reset(id, password) {
      const { error } = await db.auth.admin.updateUserById(id, {
        password,
        email_confirm: true,
      });
      if (error) throw error;
    },
    canRemove: (id) => rpc("can_remove_ride_account", { p_subject: id }),
    async remove(id) {
      const { error } = await db.auth.admin.deleteUser(id);
      if (error) throw error;
    },
  };
}
