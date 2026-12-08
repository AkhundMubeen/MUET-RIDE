import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { otpHandler, type OtpServices } from "../_shared/otp.ts";
import { services } from "../_shared/otp-services.ts";

const mail: OtpServices["mail"] = async (email, action, code) => {
  const username = Deno.env.get("GMAIL_USER")?.trim(),
    password = Deno.env.get("GMAIL_PASS")?.replace(/\s/g, "");
  if (!username || !password) throw new Error("Mail unconfigured");
  const client = new SMTPClient({
    connection: {
      hostname: "smtp.gmail.com",
      port: 465,
      tls: true,
      auth: { username, password },
    },
  });
  const purpose = {
    signup: "verify your email",
    reset: "reset your password",
    delete: "delete your account",
  }[action];
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const delivery = client.send({
      from: username,
      to: email,
      subject: "Your MUET Ride verification code",
      content:
        `Use ${code} to ${purpose} in MUET Ride. It expires in 10 minutes. Do not share this code.`,
      html:
        `<p>Use <strong>${code}</strong> to ${purpose} in MUET Ride.</p><p>It expires in 10 minutes. Do not share this code.</p>`,
    });
    await Promise.race([
      delivery,
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error("SMTP timeout")), 20_000);
      }),
    ]);
  } finally {
    clearTimeout(deadline);
    // SMTP can accept the message and subsequently close before acknowledging QUIT.
    try {
      await client.close();
    } catch { /* Delivery status has already been decided. */ }
  }
};
Deno.serve(otpHandler("send", () => services(mail)));
