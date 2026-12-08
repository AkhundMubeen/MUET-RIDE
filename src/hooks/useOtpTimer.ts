import { useEffect, useState } from "react";
import { OtpError, type OtpResponse } from "@/lib/otp";

export function useOtpTimer(active: boolean) {
  const [now, setNow] = useState(Date.now);
  const [expires, setExpires] = useState(0);
  const [resend, setResend] = useState(0);
  const ticking = active && now < Math.max(expires, resend);
  useEffect(() => {
    if (!ticking) return;
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [ticking]);
  const seconds = (until: number) =>
    Math.max(0, Math.ceil((until - now) / 1000));
  return {
    remaining: seconds(expires),
    resendIn: seconds(resend),
    start(result: OtpResponse) {
      const sent = Date.now();
      setNow(sent);
      setExpires(sent + (result.expiresIn ?? 600) * 1000);
      setResend(sent + (result.resendAfter ?? 60) * 1000);
    },
    onError(error: unknown) {
      if (error instanceof OtpError && error.retryAfter > 0) {
        setNow(Date.now());
        setResend(Date.now() + error.retryAfter * 1000);
      }
    },
  };
}
