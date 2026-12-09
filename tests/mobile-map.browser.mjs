// Runs against a throwaway local build with a simulated session and map services.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { build, preview } from "vite";

const directory = await mkdtemp(join(tmpdir(), "muet-mobile-"));
const backend = "http://127.0.0.1:54321";
process.env.VITE_SUPABASE_URL = backend;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "local-public-test";
const config = {
  build: { outDir: directory, emptyOutDir: true },
  logLevel: "error",
};
let browser, server;
try {
  await build(config);
  server = await preview({
    ...config,
    preview: { host: "127.0.0.1", port: 0 },
  });
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const failures = [];
  page.on("pageerror", (error) => failures.push(error.message));
  const user = {
    id: "10000000-0000-4000-8000-000000000000",
    aud: "authenticated",
    role: "authenticated",
    email: "student-with-a-long-address@example.invalid",
    app_metadata: {},
    user_metadata: {},
  };
  const profile = {
    id: "20000000-0000-4000-8000-000000000000",
    user_id: user.id,
    full_name: "Test rider with a longer display name",
    gender: "male",
    department: "SE",
    is_driver_mode: false,
  };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const encode = (object) =>
    Buffer.from(JSON.stringify(object)).toString("base64url");
  const session = {
    user,
    access_token: [
      encode({ alg: "HS256", typ: "JWT" }),
      encode({ exp: expires, sub: user.id, role: "authenticated" }),
      "fixture",
    ].join("."),
    token_type: "bearer",
    refresh_token: "test",
    expires_in: 3600,
    expires_at: expires,
  };
  const stops = [
    {
      id: "a",
      name: "Library",
      type: "campus",
      latitude: 25.408,
      longitude: 68.261,
    },
    {
      id: "b",
      name: "Main Gate",
      type: "campus",
      latitude: 25.403,
      longitude: 68.265,
    },
  ];
  const messages = Array.from(
    { length: 45 },
    (_, i) => ({
      id: String(i),
      user_id: profile.id,
      content: "Sample message " + i,
      created_at: new Date(1700000000000 + i * 1000).toISOString(),
    }),
  ).reverse();
  let failTiles = true, routeRequests = 0, locationRequests = 0;
  await context.routeWebSocket(/.*/, () => {});
  await context.addInitScript(({ origin, session }) => {
    if (location.origin === origin) {
      sessionStorage.setItem("splashShown", "true");
      localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
    }
  }, { origin, session });
  await context.route("**/*", async (route) => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.origin === backend) {
      let data = [];
      if (url.pathname.endsWith("/user")) data = user;
      if (url.pathname.endsWith("/profiles") && req.method() === "GET") {
        data = req.headers().accept?.includes("application/vnd.pgrst.object")
          ? profile
          : [profile];
      }
      if (url.pathname.endsWith("/locations")) {
        data = stops;
        locationRequests++;
      }
      if (url.pathname.endsWith("/global_messages") && req.method() === "GET") {
        data = messages;
      }
      if (url.pathname.endsWith("/chat_sender_profiles")) data = [profile];
      return route.fulfill({
        json: data,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS,HEAD",
        },
      });
    }
    if (url.hostname === "tile.openstreetmap.org") {
      if (failTiles) return route.abort();
      return route.fulfill({
        contentType: "image/svg+xml",
        body:
          '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#ddd"/></svg>',
      });
    }
    if (url.hostname === "router.project-osrm.org") {
      routeRequests++;
      return route.fulfill({
        json: {
          code: "Ok",
          routes: [{
            geometry: {
              type: "LineString",
              coordinates: stops.map((s) => [s.longitude, s.latitude]),
            },
          }],
        },
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }
    return route.abort();
  });
  await page.goto(origin);
  const map = page.locator(".leaflet-container"),
    scroller = page.locator("#ride-panel-content");
  await page.getByRole("heading", { name: "Request a Ride" }).waitFor();
  await page.waitForFunction(() =>
    document.querySelector("img.campus-base")?.naturalWidth > 0
  );
  await page.getByRole("button", { name: "Retry tiles" }).waitFor();
  const bounds = await map.boundingBox();
  assert.ok(
    bounds.height > 200 && bounds.y > 0 &&
      bounds.y + bounds.height <= 844 / 2 + 1,
  );
  assert.ok(await map.getByText("© OpenStreetMap contributors").isVisible());
  assert.equal(await page.locator("img.leaflet-tile-loaded").count(), 0);
  failTiles = false;
  await page.getByRole("button", { name: "Retry tiles" }).click();
  await map.locator(".leaflet-tile-loaded").first().waitFor();
  await page.getByRole("button", { name: "Retry tiles" }).waitFor({
    state: "hidden",
  });
  console.log(
    "Campus map survives a tile outage and retry restores online tiles.",
  );

  const cdp = await context.newCDPSession(page);
  async function swipe(x, y, dy) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y + dy * i / 10 }],
      });
      await page.evaluate(() =>
        new Promise((resolve) => requestAnimationFrame(resolve))
      );
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }
  const box = await scroller.boundingBox();
  await swipe(box.x + 90, box.y + box.height - 38, -150);
  await page.waitForFunction(() =>
    document.querySelector("#ride-panel-content").scrollTop > 25
  );
  const expand = page.getByRole("button", { name: "Expand ride panel" });
  const handle = await expand.boundingBox();
  await swipe(handle.x + handle.width / 2, handle.y + handle.height / 2, -90);
  await page.getByRole("button", { name: "Collapse ride panel" }).click();
  await expand.waitFor();
  assert.equal(
    await scroller.evaluate((el) => getComputedStyle(el).overflowY),
    "auto",
  );
  console.log("Native touch scrolling, handle swipe and panel collapse work.");

  await page.locator("#pickup").click();
  await page.getByRole("option", { name: "Library", exact: true }).click();
  await page.locator("#dropoff").click();
  await page.getByRole("option", { name: "Main Gate", exact: true }).click();
  await page.waitForFunction(() =>
    document.querySelector(".leaflet-overlay-pane canvas") !== null
  );
  assert.equal(routeRequests, 1);
  assert.equal(await map.locator(".ride-pin").count(), 2);
  const originalMap = await map.elementHandle();
  await page.getByRole("button", { name: /Chat\/Lobby/ }).click();
  const lounge = page.getByLabel("Lounge messages");
  await lounge.waitFor();
  assert.ok(await originalMap.evaluate((el) => el.isConnected));
  await page.waitForFunction(() =>
    document.querySelector('[aria-label="Lounge messages"]').scrollTop > 100
  );
  const start = await lounge.evaluate((el) => el.scrollTop);
  const chatBox = await lounge.boundingBox();
  await swipe(chatBox.x + 120, chatBox.y + 130, 190);
  await page.waitForFunction(
    (start) =>
      document.querySelector('[aria-label="Lounge messages"]').scrollTop <
        start - 30,
    start,
  );
  await page.getByRole("button", { name: "Back to rides" }).click();
  await map.waitFor();
  assert.ok(
    await originalMap.evaluate((el) =>
      el === document.querySelector(".leaflet-container")
    ),
  );
  assert.match(await page.locator("#pickup").innerText(), /Library/);
  assert.match(await page.locator("#dropoff").innerText(), /Main Gate/);
  assert.equal(routeRequests, 1);
  assert.equal(locationRequests, 1);
  assert.deepEqual(failures, []);
  console.log(
    "Chat scrolls and the return trip keeps the map, route and selected stops.",
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  const openMenu = page.getByRole("button", { name: "Open menu" });
  const drawer = page.getByRole("dialog", { name: "Main menu" });
  const closeMenu = drawer.getByRole("button", { name: "Close menu" });
  for (const [width, height] of [[320, 568], [390, 844], [740, 320], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await openMenu.click();
    const header = drawer.locator("header");
    const avatar = await header.locator("div").first().boundingBox();
    const name = await header.getByText(profile.full_name).boundingBox();
    const close = await closeMenu.boundingBox();
    const footer = await drawer.getByRole("button", { name: "Logout" }).boundingBox();
    assert.ok(Math.abs(avatar.y + avatar.height / 2 - close.y - close.height / 2) <= 1);
    assert.ok(close.width >= 44 && close.height >= 44);
    assert.ok(footer.y + footer.height <= height && footer.y + footer.height >= height - 12);
    assert.ok((await drawer.boundingBox()).width <= width - 44);
    const rows = drawer.locator("nav button, footer button");
    assert.equal(await rows.count(), 7);
    for (const row of await rows.all()) {
      const icon = await row.locator("svg").boundingBox();
      const label = await row.locator("span").boundingBox();
      assert.ok(Math.abs(avatar.x + avatar.width / 2 - icon.x - icon.width / 2) <= 1,
        JSON.stringify({ width, avatar, icon, row: await row.innerText() }));
      assert.ok(Math.abs(name.x - label.x) <= 1);
      assert.ok((await row.boundingBox()).height >= 44);
    }
    await drawer.getByRole("button", { name: "Settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("button", { name: "Change Password" }).click();
    const password = page.getByRole("dialog", { name: "Change Password" });
    const modal = await password.boundingBox();
    assert.ok(modal.x >= 15 && modal.y >= 15 && modal.y + modal.height <= height - 15);
    await password.getByRole("button", { name: "Close", exact: true }).click();
    await settings.getByRole("button", { name: "Close", exact: true }).click();
    await openMenu.click();
    await closeMenu.click({ trial: true });
    await closeMenu.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Open menu");
  }
  assert.deepEqual(failures, []);
  console.log("Drawer alignment, touch targets and nested settings dialogs fit four viewport sizes.");
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
