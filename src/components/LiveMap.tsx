import { memo, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import type { DisplayLocation } from "@/hooks/useLocations";
import {
  CAMPUS_BOUNDS,
  CAMPUS_CENTER,
  campusStreets,
  MAP_CREDIT,
} from "@/lib/campusMap";
import { type Point, roadRoute, toPoint } from "@/lib/roadRoute";

interface Coords {
  latitude: number;
  longitude: number;
}
interface LiveMapProps {
  locations?: DisplayLocation[];
  focusedField?: "pickup" | "dropoff" | null;
  onLocationSelect?: (name: string) => void;
  selectedPickup?: string | null;
  selectedDropoff?: string | null;
  driverLocation?: Coords | null;
  pickupCoords?: Coords | null;
  dropoffCoords?: Coords | null;
  showDriverToPickup?: boolean;
  showPickupToDropoff?: boolean;
}
const EMPTY: DisplayLocation[] = [];
const ZOOM = 15;
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const icon = (label: string, kind: string) =>
  L.divIcon({
    className: "ride-pin " + kind,
    html: label,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
const STOP = icon("•", "stop");
const BLUE = icon("P", "pickup"),
  RED = icon("D", "dropoff"),
  DRIVER = icon("🚗", "driver");
function label(text: string) {
  const el = document.createElement("span");
  el.textContent = text;
  return el;
}
const position = (c?: Coords | null) => toPoint(c?.latitude, c?.longitude);
const pinKey = (p: Point | null) => p ? p.join(",") : "";
const pairFromKey = (key: string): Point => {
  const [lat, lon] = key.split(",");
  return [Number(lat), Number(lon)];
};

const LiveMap = memo(function LiveMap({
  locations = EMPTY,
  focusedField,
  selectedPickup,
  selectedDropoff,
  onLocationSelect,
  driverLocation,
  pickupCoords,
  dropoffCoords,
  showDriverToPickup,
  showPickupToDropoff,
}: LiveMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const [tileError, setTileError] = useState(false);
  const [routeError, setRouteError] = useState(false);
  const didFit = useRef("");
  const [shown, setShown] = useState(0);
  const mode = showDriverToPickup
    ? "approach"
    : showPickupToDropoff
    ? "trip"
    : "booking";
  const select = useRef(onLocationSelect);
  useEffect(() => {
    select.current = onLocationSelect;
  }, [onLocationSelect]);

  useEffect(() => {
    if (!container.current) return;
    const m = L.map(container.current, {
      center: CAMPUS_CENTER,
      zoom: ZOOM,
      minZoom: 3,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
      trackResize: false,
    });
    map.current = m;
    L.control.attribution({ prefix: false }).addTo(m).addAttribution(
      MAP_CREDIT,
    );
    m.createPane("campus").style.zIndex = "190";
    L.imageOverlay(campusStreets, CAMPUS_BOUNDS, {
      pane: "campus",
      className: "campus-base",
      interactive: false,
      alt: "MUET campus streets",
    }).addTo(m);
    const layer = L.tileLayer(TILE_URL, {
      maxZoom: 19,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 1,
      referrerPolicy: "strict-origin-when-cross-origin",
    });
    // A slow or failed online tile leaves the georeferenced campus overview visible.
    const failed = new Set<HTMLElement>();
    const update = () => setTileError(failed.size > 0);
    layer.on("tileerror", (e: L.TileErrorEvent) => {
      failed.add(e.tile);
      update();
    });
    layer.on("tileload tileunload", (e: L.TileEvent) => {
      failed.delete(e.tile);
      update();
    });
    layer.addTo(m);
    tiles.current = layer;
    let frame = 0, wasHidden = false;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (container.current?.clientWidth && container.current?.clientHeight) {
          m.invalidateSize({ pan: false, animate: false });
          if (wasHidden) setShown((n) => n + 1);
          wasHidden = false;
        } else wasHidden = true;
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      layer.off();
      m.remove();
      tiles.current = null;
      map.current = null;
      didFit.current = "";
    };
  }, []);

  const pickup = mode === "booking"
    ? locations.find((l) => l.name === selectedPickup)
    : pickupCoords;
  const dropoff = mode === "booking"
    ? locations.find((l) => l.name === selectedDropoff)
    : dropoffCoords;
  const pickupKey = pinKey(position(pickup)),
    dropoffKey = pinKey(position(dropoff));
  const liveDriverKey = mode === "booking"
    ? ""
    : pinKey(position(driverLocation));
  const selecting = mode === "booking" ? focusedField : null;
  const points = useMemo(
    () =>
      locations.map((l) => ({ l, p: position(l) })).filter((
        v,
      ): v is { l: DisplayLocation; p: Point } => !!v.p),
    [locations],
  );

  // Stop pins and the booked route stay mounted as GPS updates move the driver.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const group = L.layerGroup().addTo(m);
    if (mode === "booking" && (selecting || (!pickupKey && !dropoffKey))) {
      const cluster = L.markerClusterGroup({
        animate: false,
        showCoverageOnHover: false,
        maxClusterRadius: 42,
        disableClusteringAtZoom: 18,
        iconCreateFunction: (c) =>
          icon(
            String(c.getChildCount()),
            selecting === "dropoff" ? "dropoff" : "cluster",
          ),
      });
      const markers = points.map(({ l, p }) => {
        const marker = L.marker(p, {
          icon: selecting === "dropoff" ? RED : selecting ? BLUE : STOP,
          title: l.displayName,
          alt: l.displayName,
        });
        if (selecting) marker.on("click", () => select.current?.(l.name));
        else marker.bindPopup(label(l.displayName));
        return marker;
      });
      cluster.addLayers(markers);
      group.addLayer(cluster);
    } else {
      if (pickupKey) {
        L.marker(pairFromKey(pickupKey), { icon: BLUE, alt: "Pickup" })
          .bindPopup(label(selectedPickup || "Pickup")).addTo(group);
      }
      if (dropoffKey && mode !== "approach") {
        L.marker(pairFromKey(dropoffKey), { icon: RED, alt: "Drop-off" })
          .bindPopup(label(selectedDropoff || "Drop-off")).addTo(group);
      }
    }
    return () => {
      m.removeLayer(group);
    };
  }, [
    points,
    mode,
    selecting,
    pickupKey,
    dropoffKey,
    selectedPickup,
    selectedDropoff,
  ]);

  const driverPin = useRef<L.Marker | null>(null);
  useEffect(() => {
    if (!map.current) return;
    if (!liveDriverKey) {
      driverPin.current?.remove();
      driverPin.current = null;
      return;
    }
    const p = pairFromKey(liveDriverKey);
    if (driverPin.current) driverPin.current.setLatLng(p);
    else {driverPin.current = L.marker(p, {
        icon: DRIVER,
        zIndexOffset: 1000,
        alt: "Driver",
      }).bindPopup(label("Driver")).addTo(map.current);}
  }, [liveDriverKey]);

  // Freeze the approach origin at the first GPS fix for this pickup.
  const [approach, setApproach] = useState<
    { pickup: string; from: string } | null
  >(null);
  useEffect(() => {
    if (mode !== "approach" || !pickupKey) {
      setApproach(null);
      return;
    }
    if (liveDriverKey && approach?.pickup !== pickupKey) {
      setApproach({ pickup: pickupKey, from: liveDriverKey });
    }
  }, [mode, pickupKey, liveDriverKey, approach]);
  const fromKey = mode === "approach"
    ? (approach?.pickup === pickupKey ? approach.from : "")
    : pickupKey;
  const toKey = mode === "approach" ? pickupKey : dropoffKey;

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const bounds = selecting
      ? points.map(({ p }) => p)
      : [fromKey, toKey].filter(Boolean).map(pairFromKey);
    const key = mode + "|" + (selecting || "") + "|" +
      bounds.map((p) => p.join(",")).join("|");
    if (didFit.current === key || !container.current?.clientHeight) return;
    didFit.current = key;
    if (bounds.length > 1) {
      m.fitBounds(L.latLngBounds(bounds), {
        padding: [24, 24],
        maxZoom: 16,
        animate: false,
      });
    } else if (bounds.length === 1) {
      m.setView(bounds[0], 16, { animate: false });
    } else m.setView(CAMPUS_CENTER, ZOOM, { animate: false });
  }, [mode, selecting, points, fromKey, toKey, shown]);

  useEffect(() => {
    const m = map.current;
    setRouteError(false);
    if (!m || selecting || !fromKey || !toKey || fromKey === toKey) return;
    const controller = new AbortController();
    let line: L.Polyline | undefined, closed = false;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    roadRoute(pairFromKey(fromKey), pairFromKey(toKey), controller.signal).then(
      (coords) => {
        if (!closed) {
          line = L.polyline(coords, {
            color: mode === "approach" ? "#2563eb" : "#dc2626",
            weight: 4,
            interactive: false,
          }).addTo(m);
        }
      },
    ).catch(() => {
      if (!closed) setRouteError(true);
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      closed = true;
      controller.abort();
      window.clearTimeout(timeout);
      line?.remove();
    };
  }, [fromKey, toKey, selecting, mode]);

  return (
    <>
      <div
        ref={container}
        className="ride-map-canvas"
        aria-label="Interactive map of MUET and nearby stops"
      />
      {(tileError || routeError) && (
        <div className="map-notice" role="status">
          {tileError && (
            <>
              Online tiles unavailable. Campus overview available around MUET.
              {" "}
              <button
                onClick={() => {
                  tiles.current?.redraw();
                }}
              >
                Retry tiles
              </button>
            </>
          )}
          {tileError && routeError && " "}
          {routeError &&
            "Road route unavailable. You can still use the map pins."}
        </div>
      )}
    </>
  );
});
export default LiveMap;
