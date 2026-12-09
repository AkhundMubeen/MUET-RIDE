import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { roadRoute, toPoint } from "../src/lib/roadRoute.ts";

test("map coordinates reject invalid, empty and missing values", () => {
  for (
    const p of [[null, null], ["", ""], ["bad", 68], [Infinity, 2], [90, 75], [
      25,
      200,
    ]]
  ) assert.equal(toPoint(...p), null);
  assert.deepEqual(toPoint("25.405", 68.26), [25.405, 68.26]);
});

test("a road request sends longitude first and displays valid geometry in Leaflet order", async (t) => {
  const signal = new AbortController().signal;
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /driving\/68\.26000,25\.40000;68\.27000,25\.41000\?/);
    assert.equal(options.signal, signal);
    return Response.json({
      code: "Ok",
      routes: [{ geometry: { coordinates: [[68.26, 25.4], [68.27, 25.41]] } }],
    });
  });
  assert.deepEqual(await roadRoute([25.4, 68.26], [25.41, 68.27], signal), [[
    25.4,
    68.26,
  ], [25.41, 68.27]]);
  assert.equal(fetch.mock.callCount(), 1);
});

test("bad or missing street geometry does not draw a fictional road", async (t) => {
  const f = t.mock.method(globalThis, "fetch");
  for (
    const answer of [
      new Response(null, { status: 503 }),
      Response.json({ code: "NoRoute", routes: [] }),
      Response.json({
        code: "Ok",
        routes: [{ geometry: { coordinates: [[68, 25], [null, 25]] } }],
      }),
    ]
  ) {
    f.mock.mockImplementationOnce(async () => answer);
    await assert.rejects(
      roadRoute([25, 68], [25.4, 68.4], new AbortController().signal),
    );
  }
});

test("the local campus overview includes real streets, buildings and its attribution", async () => {
  const db = JSON.parse(
    await readFile("public/maps/muet-campus.geojson", "utf8"),
  );
  const svg = await readFile("src/assets/campus-streets.svg", "utf8");
  assert.ok(
    db.features.some((f) =>
      f.properties.class === "road" && f.geometry.type === "LineString"
    ),
  );
  assert.ok(
    db.features.some((f) =>
      f.properties.class === "building" && f.geometry.type === "Polygon"
    ),
  );
  assert.match(svg, /OpenStreetMap contributors/);
});
