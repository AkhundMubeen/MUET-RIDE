import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./database.mjs";
import {
  digestCode,
  newCode,
  otpHandler,
} from "../supabase/functions/_shared/otp.ts";

const db = new PGlite();
const email = "24swe123@students.muet.edu.pk";
const existing = "11111111-1111-4111-8111-111111111111";
const profile = {
  full_name: "Test Student",
  phone: "03000000000",
  department: "Software Engineering",
  gender: "male",
};
const password = "a-test-password";
const row = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const rpc = async (sql, params) =>
  (await row("select public." + sql + " as result", params)).result;
let mail, changes, subject, fail;
const svc = {
  secret: "test-only-no-secrets",
  caller: async () => subject,
  reserve: (e) => rpc("reserve_ride_otp($1)", [e]),
  finish: (...a) => rpc("finish_ride_otp($1,$2,$3,$4,$5)", a),
  consume: (...a) => rpc("consume_ride_otp($1,$2,$3)", a),
  mail: async (e, a, code) => {
    if (fail) throw new Error("provider detail");
    mail.push({ e, a, code });
  },
  signup: async (...args) => changes.push(["signup", ...args]),
  reset: async (...args) => changes.push(["reset", ...args]),
  canRemove: (id) => rpc("can_remove_ride_account($1)", [id]),
  remove: async (...args) => changes.push(["delete", ...args]),
};
const send = otpHandler("send", () => svc),
  verify = otpHandler("verify", () => svc);
async function call(fn, body, method = "POST") {
  const res = await fn(
    new Request("http://local.test", {
      method,
      body: method === "POST" ? JSON.stringify({ email, ...body }) : undefined,
    }),
  );
  const data = res.status === 204 ? null : await res.json();
  return { status: res.status, ...data };
}
const signup = (otp) =>
  call(verify, {
    action: "signup",
    otp,
    userData: { ...profile, admin: true },
    password,
  });
const existingUser = () =>
  db.query(
    "insert into auth.users (id,email,raw_user_meta_data) values ($1,$2,$3)",
    [existing, email, JSON.stringify(profile)],
  );
const cooldown = () =>
  db.exec(
    "update muet_private.otp_challenges set last_send=now()-interval '61 seconds'",
  );
before(async () => migrate((q) => db.exec(q)));
beforeEach(async () => {
  mail = [];
  changes = [];
  fail = false;
  subject = null;
  await db.exec(
    "reset role; truncate auth.users cascade; truncate muet_private.otp_challenges;",
  );
});
after(() => db.close());

test("only six decimal digits, including leading zeroes, and a domain-separated HMAC", async () => {
  for (let i = 0; i < 100; i++) assert.match(newCode(), /^[0-9]{6}$/);
  const digest = (e, a) => digestCode(svc.secret, e, a, "000001");
  assert.notEqual(await digest(email, "signup"), await digest(email, "reset"));
  assert.notEqual(
    await digest(email, "signup"),
    await digest("24swe987@students.muet.edu.pk", "signup"),
  );
});
test("CORS, verbs, recipient and action validation fail before delivery", async () => {
  assert.equal((await call(send, {}, "OPTIONS")).status, 204);
  assert.equal((await call(send, {}, "GET")).status, 405);
  for (
    const body of [
      { email: "not-muet@example.org" },
      { email: email + "\r\nBcc:other@example.org" },
      { email: null },
      { action: "other" },
    ]
  ) {
    assert.ok((await call(send, body)).error);
  }
  assert.equal(mail.length, 0);
});
test("signup normalizes email, strictly limits metadata, and consumes a code once", async () => {
  assert.ok(
    (await call(send, {
      email: "  " + email.toUpperCase() + "  ",
      action: "signup",
    })).success,
  );
  assert.equal(mail[0].e, email);
  assert.ok(
    (await call(verify, {
      otp: mail[0].code,
      password,
      userData: { ...profile, phone: "invalid" },
    })).error,
  );
  const result = await Promise.all([
    signup(mail[0].code),
    signup(mail[0].code),
  ]);
  assert.equal(result.filter((x) => x.success).length, 1);
  assert.deepEqual(changes, [["signup", email, password, profile]]);
});
test("reset code cannot sign up or delete, and only changes the bound user", async () => {
  await existingUser();
  subject = existing;
  await call(send, { action: "reset" });
  const otp = mail[0].code;
  assert.ok((await signup(otp)).error);
  assert.ok((await call(verify, { otp, action: "delete" })).error);
  assert.ok(
    (await call(verify, { otp, password, action: "reset" })).passwordReset,
  );
  assert.deepEqual(changes, [["reset", existing, password]]);
});
test("re-registration never changes an existing password", async () => {
  await existingUser();
  await call(send, { action: "signup" });
  assert.ok((await signup(mail[0].code)).userExists);
  assert.deepEqual(changes, []);
});
test("unknown reset requests have the same public result and send nothing", async () => {
  assert.equal((await call(send, { action: "reset" })).success, true);
  assert.equal(mail.length, 0);
});
test("delete requires the matching session at send and at verification", async () => {
  await existingUser();
  assert.ok((await call(send, { action: "delete" })).error);
  subject = existing;
  await call(send, { action: "delete" });
  const otp = mail[0].code;
  subject = null;
  assert.ok((await call(verify, { action: "delete", otp })).error);
  subject = existing;
  assert.ok((await call(verify, { action: "delete", otp })).accountDeleted);
  assert.deepEqual(changes, [["delete", existing]]);
});
test("a ride opened after sending a deletion code prevents removal", async () => {
  await existingUser();
  subject = existing;
  await call(send, { action: "delete" });
  await db.exec(
    "insert into rides(passenger_id,type,pickup,dropoff,offered_price) select id,'campus','A','B',100 from profiles",
  );
  const result = await call(verify, { action: "delete", otp: mail[0].code });
  assert.match(result.error, /close open rides/);
  assert.deepEqual(changes, []);
});

test("three bad guesses lock the challenge without resetting the send budget", async () => {
  await call(send, {});
  const code = mail[0].code;
  for (let i = 0; i < 3; i++) {
    assert.ok((await signup(code === "123456" ? "000000" : "123456")).error);
  }
  assert.ok((await signup(code)).error);
  assert.ok((await call(send, {})).rateLimited);
  assert.equal(changes.length, 0);
});
test("expiry is enforced by the database", async () => {
  await call(send, {});
  await db.exec("update muet_private.otp_challenges set expires_at=now()");
  assert.ok((await signup(mail[0].code)).error);
});
test("a failed resend preserves the delivered code, masks provider details and releases quota", async () => {
  await call(send, {});
  await cooldown();
  fail = true;
  const result = await call(send, {});
  assert.equal(result.status, 503);
  assert.doesNotMatch(result.error, /provider detail/);
  assert.equal(
    (await row("select sends from muet_private.otp_challenges")).sends,
    1,
  );
  assert.ok((await signup(mail[0].code)).success);
});
test("resend rotates the code, respects two sends per window and resets on time", async () => {
  await Promise.all([call(send, {}), call(send, {})]);
  assert.equal(mail.length, 1);
  await cooldown();
  await call(send, {});
  assert.equal(mail.length, 2);
  if (mail[0].code !== mail[1].code) {
    assert.ok((await signup(mail[0].code)).error);
  }
  await cooldown();
  assert.ok((await call(send, {})).retryAfter > 60);
  await db.exec(
    "update muet_private.otp_challenges set window_start=now()-interval '11 minutes'",
  );
  assert.ok((await call(send, {})).success);
});

test("the first OTP request after ten years of inactivity starts a fresh challenge", async () => {
  await call(send, {});
  await db.exec(`
    update muet_private.otp_challenges
    set last_send=clock_timestamp()-interval '10 years',
        window_start=clock_timestamp()-interval '10 years',
        expires_at=clock_timestamp()-interval '10 years',
        sends=2, digest=repeat('a',64), attempts=3
  `);

  const result = await call(send, {});
  const challenge = await row(
    "select sends, attempts, expires_at > now() as active from muet_private.otp_challenges",
  );
  assert.equal(result.success, true);
  assert.equal(mail.length, 2);
  assert.equal(challenge.sends, 1);
  assert.equal(challenge.attempts, 0);
  assert.equal(challenge.active, true);
});

test("server permissions protect challenge rows and account lookup", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(svc.reserve(email), /permission denied/);
    await assert.rejects(
      db.exec("select * from muet_private.otp_challenges"),
      /permission denied/,
    );
    await assert.rejects(
      db.exec("select muet_private.otp_subject('dummy')"),
      /permission denied/,
    );
    await db.exec("reset role");
  }
  await existingUser();
  await db.exec("set role service_role");
  assert.equal((await svc.reserve(email)).subject, existing);
});
