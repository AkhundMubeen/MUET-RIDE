export type Action = "signup" | "reset" | "delete";
export type Profile = {
  full_name: string;
  phone: string;
  department: string;
  gender: string;
};
export const invalidCode =
  "That code is invalid or has expired. Request a new code and try again.";
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Cache-Control": "no-store",
};
export function json(value: object, status = 200) {
  return Response.json(value, { status, headers: cors });
}
export class InputError extends Error {}
export function normalizeEmail(input: unknown): string {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (
    !/^\d{2}[a-z]+\d+@students\.muet\.edu\.pk$/.test(email) ||
    email.length > 100
  ) {
    throw new InputError("Enter your MUET student email address.");
  }
  return email;
}
export function parseAction(input: unknown): Action {
  if (input === undefined) return "signup"; // Previously published clients omit this in signup.
  if (input === "signup" || input === "reset" || input === "delete") {
    return input;
  }
  throw new InputError("Invalid verification request.");
}
export function parseProfile(input: unknown): Profile {
  const p = (input ?? {}) as Partial<Profile>;
  if (
    typeof p.full_name !== "string" || p.full_name.trim().length < 2 ||
    p.full_name.trim().length > 100 ||
    typeof p.phone !== "string" || !/^03\d{9}$/.test(p.phone) ||
    typeof p.department !== "string" || !p.department.trim() ||
    p.department.length > 100 ||
    typeof p.gender !== "string" ||
    !["male", "female", "other"].includes(p.gender)
  ) {
    throw new InputError(
      "Check your name, department, gender and 11-digit mobile number.",
    );
  }
  return {
    full_name: p.full_name.trim(),
    phone: p.phone,
    department: p.department.trim(),
    gender: p.gender,
  };
}
export function newCode(): string {
  const n = new Uint32Array(1);
  do {
    crypto.getRandomValues(n);
  } while (n[0] >= 4294000000);
  return (n[0] % 1000000).toString().padStart(6, "0");
}
export async function digestCode(
  secret: string,
  email: string,
  action: Action,
  code: string,
) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(["muet-ride-otp-v1", email, action, code].join("\n")),
  );
  return Array.from(
    new Uint8Array(bytes),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export interface OtpServices {
  secret: string;
  caller(req: Request, email: string): Promise<string | null>;
  reserve(
    email: string,
  ): Promise<{ ticket: string; subject: string | null; retry?: number }>;
  finish(
    email: string,
    ticket: string,
    action: Action,
    subject: string | null,
    digest: string | null,
  ): Promise<boolean>;
  consume(
    email: string,
    action: Action,
    digest: string,
  ): Promise<{ ok: boolean; subject: string | null }>;
  mail(email: string, action: Action, code: string): Promise<void>;
  signup(email: string, password: string, profile: Profile): Promise<void>;
  reset(id: string, password: string): Promise<void>;
  canRemove(id: string): Promise<boolean>;
  remove(id: string): Promise<void>;
}
export function otpHandler(
  mode: "send" | "verify",
  services: () => OtpServices,
) {
  return async (req: Request) => {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (req.method !== "POST") return json({ error: "Use POST." }, 405);
    let stage = "request";
    try {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new InputError("Invalid verification request.");
      }
      const email = normalizeEmail(body.email),
        action = parseAction(body.action),
        svc = services();
      const caller = action === "delete" ? await svc.caller(req, email) : null;
      if (action === "delete" && !caller) {
        throw new InputError(
          "Sign in to your own account to confirm deletion.",
        );
      }
      if (action === "delete" && caller && !(await svc.canRemove(caller))) {
        throw new InputError(
          "Switch to passenger mode and close open rides first. If you have shared ride history, contact support to protect the other rider’s records.",
        );
      }
      if (mode === "send") {
        stage = "reserve";
        const { ticket, subject, retry } = await svc.reserve(email);
        if (retry) {
          return json({
            error:
              `Please wait ${retry} seconds before requesting another code.`,
            rateLimited: true,
            retryAfter: retry,
          });
        }
        const accepted = { success: true, expiresIn: 600, resendAfter: 60 };
        const code = newCode(),
          digest = await digestCode(svc.secret, email, action, code);
        // Return the same public response for a reset of an unknown address.
        if (action === "reset" && !subject) {
          await svc.finish(email, ticket, action, null, digest);
          return json(accepted);
        }
        if (action === "delete" && caller !== subject) {
          throw new InputError(
            "Sign in to your own account to confirm deletion.",
          );
        }
        stage = "mail";
        try {
          await svc.mail(email, action, code);
        } catch (err) {
          await svc.finish(email, ticket, action, subject, null);
          throw err;
        }
        stage = "activate";
        if (!await svc.finish(email, ticket, action, subject, digest)) {
          throw new InputError(
            "A newer code was requested. Use the latest email.",
          );
        }
        return json(accepted);
      }
      if (typeof body.otp !== "string" || !/^\d{6}$/.test(body.otp)) {
        throw new InputError("Enter the six-digit verification code.");
      }
      if (
        action !== "delete" &&
        (typeof body.password !== "string" || body.password.length < 6 ||
          new TextEncoder().encode(body.password).length > 72)
      ) {
        throw new InputError(
          "Use a password of at least 6 characters and at most 72 bytes.",
        );
      }
      const profile = action === "signup" ? parseProfile(body.userData) : null;
      stage = "consume";
      const result = await svc.consume(
        email,
        action,
        await digestCode(svc.secret, email, action, body.otp),
      );
      if (!result.ok) throw new InputError(invalidCode);
      stage = "account";
      if (action === "signup") {
        if (result.subject) return json({ success: true, userExists: true });
        await svc.signup(email, body.password, profile!);
        return json({ success: true });
      }
      if (
        !result.subject || (action === "delete" && result.subject !== caller)
      ) throw new InputError(invalidCode);
      if (action === "reset") {
        await svc.reset(result.subject, body.password);
        return json({ success: true, passwordReset: true });
      }
      await svc.remove(result.subject);
      return json({ success: true, accountDeleted: true });
    } catch (error) {
      if (error instanceof InputError) return json({ error: error.message });
      console.error("OTP operation failed", { mode, stage }); // Never log emails, codes, or provider responses.
      return json({
        error: stage === "mail"
          ? "Email delivery failed. Wait a minute and request a new code."
          : "Verification is temporarily unavailable. Please request a new code and try again.",
      }, 503);
    }
  };
}
