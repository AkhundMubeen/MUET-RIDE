import { otpHandler } from "../_shared/otp.ts";
import { services } from "../_shared/otp-services.ts";

Deno.serve(otpHandler("verify", () =>
  services(async () => {
    throw new Error("Unexpected mail operation");
  })));
