import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./database.mjs";

const db = new PGlite();
const uid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const exec = async (query, args = []) =>
  (await one("select " + query + " as result", args)).result;
let passenger, driver, other, ride;
const as = async (n) =>
  db.exec(
    "reset role; set role authenticated; set request.jwt.claim.sub='" + uid(n) +
      "'",
  );
const bid = async (n = 2, price = 130) => {
  await as(n);
  const id = n === 2 ? driver : other;
  assert.ok(
    (await exec("negotiate_ride($1,$2,$3)", [ride, id, price])).success,
  );
  return (await one(
    "select id from bids where ride_id=$1 and driver_id=$2 and status='pending'",
    [ride, id],
  )).id;
};
const accept = (id, r = ride) => exec("accept_ride_bid($1,$2)", [r, id]);
const direct = (id = driver, fare = 100, r = ride) =>
  exec("accept_ride($1,$2,$3)", [r, id, fare]);
const newRide = async () =>
  (await one(
    "insert into rides(passenger_id,type,pickup,dropoff,offered_price) values ($1,'campus','A','B',100) returning id",
    [passenger],
  )).id;

before(() => migrate((q) => db.exec(q)));
after(() => db.close());
beforeEach(async () => {
  await db.exec("reset role; truncate auth.users cascade;");
  for (const n of [1, 2, 3]) {
    await db.query(
      "insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)",
      [
        uid(n),
        "24swe00" + n + "@students.muet.edu.pk",
        JSON.stringify({
          full_name: "Student " + n,
          phone: "0300000000" + n,
          gender: n === 3 ? "female" : "male",
          department: "Software Engineering",
        }),
      ],
    );
  }
  await db.exec(
    "update profiles set is_driver_mode=true where user_id<>'" + uid(1) + "'",
  );
  [passenger, driver, other] =
    (await db.query("select id from profiles order by user_id")).rows.map((r) =>
      r.id
    );
  await as(1);
  ride = await newRide();
});

test("only the ride owner can accept the matching bid, with the stored fare", async () => {
  const first = await bid(), second = await bid(3, 175);
  assert.equal((await accept(first)).success, false);
  await as(1);
  assert.equal((await accept(first, await newRide())).success, false);
  assert.equal((await accept(first)).success, true);
  assert.equal((await accept(second)).success, false);
  const row = await one(
    "select driver_id,final_price::int,status from rides where id=$1",
    [ride],
  );
  assert.deepEqual(row, {
    driver_id: driver,
    final_price: 130,
    status: "accepted",
  });
  assert.equal(
    await exec("(select status from bids where id=$1)", [second]),
    "declined",
  );
  assert.equal(await exec("cancel_open_ride($1)", [ride]), false);
  assert.equal(await exec("complete_ride($1,null)", [ride]), null);
  await as(2);
  assert.ok((await exec("complete_ride($1,$2)", [ride, driver])).success);
  assert.equal(await exec("(select count(*)::int from bids)"), 0);
});
test("an expired bid cannot be accepted or alter the ride", async () => {
  const id = await bid();
  await db.exec(
    "reset role; update bids set created_at=now()-interval '61 seconds'",
  );
  await as(1);
  assert.equal((await accept(id)).success, false);
  assert.equal(
    (await one("select status from rides where id=$1", [ride])).status,
    "negotiating",
  );
});
test("driver acceptance rejects impersonation, self-acceptance, stale prices and double booking", async () => {
  const second = await newRide();
  assert.equal((await direct(passenger)).success, false);
  await as(2);
  assert.equal((await direct(other)).success, false);
  assert.equal((await direct(driver, 900)).success, false);
  assert.equal((await direct()).success, true);
  assert.equal((await direct(driver, 100, second)).success, false);
  await as(3);
  assert.equal((await direct(other)).success, false);
});
test("female-only requests are enforced on both paths", async () => {
  await db.exec("reset role; update rides set gender_filter=true");
  const id = await bid();
  assert.equal((await direct()).success, false);
  await as(1);
  assert.equal((await accept(id)).success, false);
  await as(3);
  assert.equal((await direct(other)).success, true);
});
test("counter and cancel are owner-only, and close stale bids atomically", async () => {
  const id = await bid();
  assert.equal(await exec("revise_ride_offer($1,111)", [ride]), false);
  assert.equal(await exec("cancel_open_ride($1)", [ride]), false);
  await as(1);
  assert.equal(await exec("revise_ride_offer($1,111)", [ride]), true);
  assert.equal((await accept(id)).success, false);
  assert.equal(
    await exec("(select status from bids where id=$1)", [id]),
    "countered",
  );
  await bid(3);
  await as(1);
  assert.equal(await exec("cancel_open_ride($1)", [ride]), true);
  assert.equal(
    await exec("(select count(*)::int from bids where status='pending')"),
    0,
  );
  assert.equal(
    await exec("(select status from rides where id=$1)", [ride]),
    "cancelled",
  );
});
test("clients cannot forge a bid, a driver ID, an acceptance, or an assigned ride", async () => {
  const id = await bid();
  await assert.rejects(
    db.query("update bids set counter_price=1 where id=$1", [id]),
    /permission denied/,
  );
  await as(1);
  await assert.rejects(
    db.query("update bids set status='accepted' where id=$1", [id]),
    /row-level security/,
  );
  await assert.rejects(
    db.query(
      "insert into rides(passenger_id,type,pickup,dropoff,offered_price,status,driver_id) values($1,'campus','A','B',50,'accepted',$2)",
      [passenger, driver],
    ),
    /row-level security/,
  );
  await db.exec("reset role; set role anon");
  await assert.rejects(direct(), /permission denied/);
  await assert.rejects(accept(id), /permission denied/);
});
test("shared ride history blocks self-service deletion for both parties", async () => {
  await as(2);
  assert.ok((await direct()).success);
  await db.exec(
    "reset role; update rides set status='completed'; update profiles set is_driver_mode=false",
  );
  await db.exec("set role service_role");
  assert.equal(await exec("can_remove_ride_account($1)", [uid(2)]), false);
  assert.equal(await exec("can_remove_ride_account($1)", [uid(1)]), false);
  assert.equal(await exec("can_remove_ride_account($1)", [uid(3)]), true);
  await as(1);
  await assert.rejects(
    exec("can_remove_ride_account($1)", [uid(2)]),
    /permission denied/,
  );
});

test("mode changes wait for open requests and live bids, then persist to the right profile", async () => {
  assert.equal(await exec("switch_ride_mode(true)"), false);
  const id = await bid();
  assert.equal(await exec("switch_ride_mode(false)"), false);
  await as(1);
  await db.query("update bids set status='declined' where id=$1", [id]);
  await as(2);
  assert.equal(await exec("switch_ride_mode(false)"), true);
  assert.equal(
    await exec("(select is_driver_mode from profiles where id=$1)", [driver]),
    false,
  );
  assert.equal(await exec("switch_ride_mode(true)"), true);
  assert.equal((await direct()).success, true);
  assert.equal(await exec("switch_ride_mode(false)"), false);
});

test("lounge view shows only sender names and departments and rejects anonymous access", async () => {
  assert.equal(
    await exec("(select count(*)::int from chat_sender_profiles)"),
    0,
  );
  await db.query(
    "insert into global_messages(user_id,content) values($1,'Hello')",
    [passenger],
  );
  await as(2);
  const row = await one("select * from chat_sender_profiles");
  assert.equal(row.id, passenger);
  assert.deepEqual(Object.keys(row).sort(), ["department", "full_name", "id"]);
  await db.exec("reset role; set role anon");
  await assert.rejects(
    one("select * from chat_sender_profiles"),
    /permission denied/,
  );
});

test("clients cannot bypass OTP or cancellation by directly deleting records", async () => {
  await assert.rejects(db.exec("delete from rides"), /permission denied/);
  await assert.rejects(db.exec("delete from profiles"), /permission denied/);
  assert.equal(
    await exec(
      "has_function_privilege('anon','public.handle_new_user()','EXECUTE')",
    ),
    false,
  );
  assert.equal(
    await exec(
      "has_function_privilege('authenticated','public.handle_new_user()','EXECUTE')",
    ),
    false,
  );
  assert.equal(await exec("(select count(*)::int from rides)"), 1);
  assert.equal(await exec("cancel_open_ride($1)", [ride]), true);
  await db.exec("update profiles set full_name='New Name'");
  await db.exec("reset role");
  assert.equal(
    await exec(
      "(select count(*)::int from profiles where full_name='New Name')",
    ),
    1,
  );
});
