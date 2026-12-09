export type Point = [number, number];

export function toPoint(lat: unknown, lon: unknown): Point | null {
  if (
    (typeof lat !== "number" && typeof lat !== "string") ||
    (typeof lon !== "number" && typeof lon !== "string")
  ) return null;
  if (String(lat).trim() === "" || String(lon).trim() === "") return null;
  const y = Number(lat), x = Number(lon);
  return Number.isFinite(y) && Math.abs(y) <= 85.051129 && Number.isFinite(x) &&
      Math.abs(x) <= 180
    ? [y, x]
    : null;
}

export async function roadRoute(
  start: Point,
  end: Point,
  signal: AbortSignal,
): Promise<Point[]> {
  const pair = ([lat, lon]: Point) => lon.toFixed(5) + "," + lat.toFixed(5);
  const url = "https://router.project-osrm.org/route/v1/driving/" +
    pair(start) + ";" + pair(end) +
    "?overview=simplified&geometries=geojson&steps=false";
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("Road route unavailable");
  const result = await response.json();
  const coords: unknown = result.routes?.[0]?.geometry?.coordinates;
  if (
    result.code !== "Ok" || !Array.isArray(coords) || coords.length < 2 ||
    coords.length > 20000
  ) throw new Error("Invalid route");
  return coords.map((p: unknown) => {
    const point = Array.isArray(p) && toPoint(p[1], p[0]);
    if (!point) throw new Error("Invalid route coordinates");
    return point;
  });
}
