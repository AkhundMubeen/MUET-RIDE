import { supabase } from "@/integrations/supabase/client";
import { getPublicErrorMessage } from "./errorUtils";

type OtpAction = "signup" | "reset" | "delete";
export type SignupProfile = {
  full_name: string;
  department: string;
  phone: string;
  gender: string;
};
type VerifyRequest =
  & { email: string; otp: string }
  & (
    | { action: "signup"; password: string; userData: SignupProfile }
    | { action: "reset"; password: string }
    | { action: "delete" }
  );
export type OtpResponse = {
  success?: boolean;
  userExists?: boolean;
  userConfirmed?: boolean;
  passwordReset?: boolean;
  accountDeleted?: boolean;
  error?: string;
  retryAfter?: number;
  expiresIn?: number;
  resendAfter?: number;
};
export class OtpError extends Error {
  retryAfter: number;
  constructor(message: string, retryAfter = 0) {
    super(message);
    this.retryAfter = retryAfter;
  }
}

export const otpMessage = (error: unknown) =>
  error instanceof OtpError ? error.message : getPublicErrorMessage(error);

async function invoke(
  name: "send-otp-email" | "verify-otp",
  body: VerifyRequest | { email: string; action: OtpAction },
) {
  const { data, error } = await supabase.functions.invoke<OtpResponse>(name, {
    body: { ...body, email: body.email.trim().toLowerCase() },
  });
  // Supabase puts non-2xx JSON on the Response in FunctionsHttpError.context.
  if (error) {
    const response = error.context;
    if (response instanceof Response && response.status === 503) {
      const result = await response.json().catch(() => null);
      if (typeof result?.error === "string") throw new OtpError(result.error);
    }
    throw new OtpError(
      "Could not reach verification. Check your connection and try again.",
    );
  }
  if (data?.error) throw new OtpError(data.error, data.retryAfter);
  if (name === "send-otp-email" && data?.userExists && data.userConfirmed) {
    return data;
  }
  if (!data?.success) {
    throw new OtpError("Verification did not finish. Please try again.");
  }
  if (
    name === "verify-otp" &&
    ((body.action === "reset" && !data.passwordReset) ||
      (body.action === "delete" && !data.accountDeleted))
  ) {
    throw new OtpError(
      "The account change was not confirmed. Please try again.",
    );
  }
  return data;
}
export const sendOtp = (email: string, action: OtpAction) =>
  invoke("send-otp-email", { email, action });
export const verifyOtp = (body: VerifyRequest) => invoke("verify-otp", body);
