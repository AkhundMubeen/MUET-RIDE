import { useEffect, useRef, useCallback, memo, useMemo } from "react";
import L, { MarkerCluster, MarkerClusterGroup } from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "leaflet-routing-machine";
import "leaflet-routing-machine/dist/leaflet-routing-machine.css";
import { DisplayLocation } from "@/hooks/useLocations";

interface RoutingControl extends L.Control {
  route(): void;
  on(event: string, handler: () => void): this;
}
const routing = (L as typeof L & {
  Routing: {
    control(options: Record<string, unknown>): RoutingControl;
    osrmv1(options: Record<string, unknown>): unknown;
  };
}).Routing;

interface DriverLocationData {
  latitude: number;
  longitude: number;
}

interface LiveMapProps {
  locations?: DisplayLocation[];
  focusedField?: "pickup" | "dropoff" | null;
  onLocationSelect?: (locationName: string) => void;
  selectedPickup?: string | null;
  selectedDropoff?: string | null;
  driverLocation?: DriverLocationData | null;
  pickupCoords?: { latitude: number; longitude: number } | null;
  dropoffCoords?: { latitude: number; longitude: number } | null;
  showDriverToPickup?: boolean;
  showPickupToDropoff?: boolean;
}

// Initialize map center
const DEFAULT_CENTER: L.LatLngTuple = [25.3870, 68.2720];
const DEFAULT_ZOOM = 13.6;

// Static icon creation function (outside component for performance)
function createMarkerIconStatic(color: string, isDriver = false) {
  const bgColor = color === "blue" ? "#3b82f6" : color === "red" ? "#ef4444" : color === "green" ? "#22c55e" : "#3b82f6";
  const size = isDriver ? 40 : 32;
  
  const iconHtml = isDriver ? `<div style="
      width: ${size}px; 
      height: ${size}px; 
      background-color: ${bgColor}; 
      border-radius: 50%; 
      border: 3px solid white; 
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      animation: pulse 2s infinite;
    ">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/>
        <circle cx="7" cy="17" r="2"/>
        <circle cx="17" cy="17" r="2"/>
      </svg>
    </div>` : `<div style="
      width: ${size}px; 
      height: ${size}px; 
      background-color: ${bgColor}; 
      border-radius: 50%; 
      border: 3px solid white; 
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    ">
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
        <circle cx="12" cy="10" r="3"/>
      </svg>
    </div>`;
  
  return L.divIcon({
    html: iconHtml,
    className: "custom-marker",
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
  });
}

// Pre-create icons outside component
const BLUE_ICON = createMarkerIconStatic("blue");
const RED_ICON = createMarkerIconStatic("red");
const GREEN_DRIVER_ICON = createMarkerIconStatic("green", true);

const LiveMap = memo(({ 
  locations = [], 
  focusedField, 
  onLocationSelect,
  selectedPickup,
  selectedDropoff,
  driverLocation,
  pickupCoords,
  dropoffCoords,
  showDriverToPickup = false,
  showPickupToDropoff = false,
}: LiveMapProps) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const clusterGroup = useRef<MarkerClusterGroup | null>(null);
  const routingControl = useRef<RoutingControl>(null);
  const driverRoutingControl = useRef<RoutingControl>(null);
  const driverMarker = useRef<L.Marker | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const dropoffMarkerRef = useRef<L.Marker | null>(null);
  const modeRef = useRef<"booking" | "driverToPickup" | "pickupToDropoff">("booking");
  
  // Track if we've drawn the initial blue route (to prevent OSRM spam)
  const hasDrawnInitialBlueRouteRef = useRef(false);
  
  // Track if we've drawn the Phase 2 red route (to prevent OSRM spam)
  const hasDrawnPhase2RedRouteRef = useRef(false);

  // Create cluster icon based on focused field color
  const createClusterIcon = useCallback((cluster: MarkerCluster, color: string) => {
    const count = cluster.getChildCount();
    const bgColor = color === "red" ? "#ef4444" : "#3b82f6";
    
    return L.divIcon({
      html: `<div style="
        width: 40px;
        height: 40px;
        background-color: ${bgColor};
        border-radius: 50%;
        border: 3px solid white;
        box-shadow: 0 3px 10px rgba(0,0,0,0.3);
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        font-weight: bold;
        font-size: 14px;
      ">${count}</div>`,
      className: "custom-cluster-icon",
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });
  }, []);

  // Initialize map once
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    map.current = L.map(mapContainer.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
      dragging: true,
      touchZoom: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      boxZoom: true,
      keyboard: true,
    });

    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      maxZoom: 19,
      subdomains: "abcd",
    }).addTo(map.current);

    return () => {
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
    };
  }, []);

  // Memoize location lookup for performance
  const pickupLocation = useMemo(() => 
    selectedPickup ? locations.find(loc => loc.name === selectedPickup) : null,
    [selectedPickup, locations]
  );
  
  const dropoffLocation = useMemo(() => 
    selectedDropoff ? locations.find(loc => loc.name === selectedDropoff) : null,
    [selectedDropoff, locations]
  );

  // Track if we've already auto-fitted for current mode to avoid constant re-centering
  const hasAutoFittedRef = useRef<string | null>(null);

  // Update driver marker position smoothly (auto-fit only once per mode change)
  // IMPORTANT: This ONLY moves the marker - it does NOT recalculate any routes
  useEffect(() => {
    if (!map.current || !showDriverToPickup || !driverLocation || !pickupCoords) return;

    const driverLatLng: L.LatLngTuple = [driverLocation.latitude, driverLocation.longitude];
    const pickupLatLng: L.LatLngTuple = [pickupCoords.latitude, pickupCoords.longitude];

    // Only update marker position - do NOT touch routing control
    if (driverMarker.current) {
      driverMarker.current.setLatLng(driverLatLng);
    }

    // Auto-fit bounds only once when entering driver tracking mode
    const fitKey = `driver-${pickupCoords.latitude}-${pickupCoords.longitude}`;
    if (hasAutoFittedRef.current !== fitKey) {
      const bounds = L.latLngBounds([driverLatLng, pickupLatLng]);
      map.current.fitBounds(bounds, {
        paddingTopLeft: [60, 60],
          paddingBottomRight: [60, 350],
        maxZoom: 16,
        animate: true,
        duration: 0.5,
      });
      hasAutoFittedRef.current = fitKey;
    }
  }, [driverLocation, showDriverToPickup, pickupCoords]);

  // Update driver marker position during Phase 2 (pickupToDropoff)
  // IMPORTANT: This ONLY moves the marker - it does NOT recalculate the red route
  useEffect(() => {
    if (!map.current || !showPickupToDropoff || !driverLocation) return;

    const driverLatLng: L.LatLngTuple = [driverLocation.latitude, driverLocation.longitude];

    // Only update marker position - do NOT touch routing control
    if (driverMarker.current) {
      driverMarker.current.setLatLng(driverLatLng);
    }
  }, [driverLocation, showPickupToDropoff]);

  // Reset auto-fit flag and route flags when mode changes
  useEffect(() => {
    if (!showDriverToPickup && !showPickupToDropoff) {
      hasAutoFittedRef.current = null;
      hasDrawnInitialBlueRouteRef.current = false;
      hasDrawnPhase2RedRouteRef.current = false;
    }
  }, [showDriverToPickup, showPickupToDropoff]);

  // Update markers and routes based on state
  useEffect(() => {
    if (!map.current) return;

    const enableInteractions = () => {
      if (!map.current) return;
      // Be explicit: active-ride overlays should never disable panning/zooming
      map.current.dragging.enable();
      map.current.touchZoom.enable();
      map.current.doubleClickZoom.enable();
      map.current.scrollWheelZoom.enable();
      map.current.boxZoom.enable();
      map.current.keyboard.enable();
      // Tap handler is only present on some mobile browsers
      (map.current as L.Map & {tap?: L.Handler}).tap?.enable();
    };

    // Clean up overlays - with option to preserve driver marker for Phase 1 → Phase 2 transition
    const clearAllOverlays = (preserveDriverMarker = false) => {
      if (!map.current) return;

      // Remove existing cluster group
      if (clusterGroup.current) {
        map.current.removeLayer(clusterGroup.current);
        clusterGroup.current = null;
      }

      // Remove existing routing controls (blue route from Phase 1)
      if (routingControl.current) {
        map.current.removeControl(routingControl.current);
        routingControl.current = null;
      }
      if (driverRoutingControl.current) {
        map.current.removeControl(driverRoutingControl.current);
        driverRoutingControl.current = null;
      }

      // Remove existing markers - but optionally keep driver marker for Phase 2 continuity
      if (driverMarker.current && !preserveDriverMarker) {
        map.current.removeLayer(driverMarker.current);
        driverMarker.current = null;
      }
      if (pickupMarkerRef.current) {
        map.current.removeLayer(pickupMarkerRef.current);
        pickupMarkerRef.current = null;
      }
      if (dropoffMarkerRef.current) {
        map.current.removeLayer(dropoffMarkerRef.current);
        dropoffMarkerRef.current = null;
      }
    };

    const mode: "booking" | "driverToPickup" | "pickupToDropoff" = showDriverToPickup
      ? "driverToPickup"
      : showPickupToDropoff
        ? "pickupToDropoff"
        : "booking";

    const modeChanged = modeRef.current !== mode;
    const previousMode = modeRef.current;

    // IMPORTANT: Only do destructive cleanup when switching modes.
    // If we tear down + rebuild routing during GPS updates, Leaflet can feel "locked"
    // because the routing layer keeps re-initializing.
    if (modeChanged) {
      // When transitioning from Phase 1 (driverToPickup) to Phase 2 (pickupToDropoff),
      // preserve the driver marker so it continues moving during the trip
      const preserveDriver = previousMode === "driverToPickup" && mode === "pickupToDropoff";
      clearAllOverlays(preserveDriver);
      
      // Reset the blue route flag when switching to driverToPickup mode
      if (mode === "driverToPickup") {
        hasDrawnInitialBlueRouteRef.current = false;
      }
      // Reset the red route flag when switching to pickupToDropoff mode
      if (mode === "pickupToDropoff") {
        hasDrawnPhase2RedRouteRef.current = false;
      }
    }

    // ACTIVE RIDE MODE: Show driver -> pickup tracking
    if (mode === "driverToPickup") {
      modeRef.current = mode;
      if (!pickupCoords) {
        enableInteractions();
        return;
      }

      const pickupLatLng: L.LatLngTuple = [pickupCoords.latitude, pickupCoords.longitude];

      // Always show pickup marker
      if (!pickupMarkerRef.current) {
        pickupMarkerRef.current = L.marker(pickupLatLng, { icon: BLUE_ICON })
          .bindPopup("🔵 Your Pickup")
          .addTo(map.current);
      } else {
        pickupMarkerRef.current.setLatLng(pickupLatLng);
      }

      // Only show driver marker and route if we have driver location
      if (driverLocation) {
        const driverLatLng: L.LatLngTuple = [driverLocation.latitude, driverLocation.longitude];

        if (!driverMarker.current) {
          driverMarker.current = L.marker(driverLatLng, {
            icon: GREEN_DRIVER_ICON,
            zIndexOffset: 1000,
          }).addTo(map.current);
          driverMarker.current.bindPopup("🚗 Driver is on the way");
        } else {
          driverMarker.current.setLatLng(driverLatLng);
        }

        // ANTI-SPAM OSRM LOGIC (Requirement 1):
        // The blue route from driver's INITIAL location to pickup is drawn EXACTLY ONCE
        // when the ride is accepted. We do NOT recalculate/update waypoints as driver moves.
        // Only the driver marker icon moves freely on top of the static blue route line.
        if (!hasDrawnInitialBlueRouteRef.current && !driverRoutingControl.current) {
          const osrmRouter = routing.osrmv1({
            serviceUrl: "https://router.project-osrm.org/route/v1",
            profile: "driving",
          });

          const control = routing.control({
            router: osrmRouter,
            waypoints: [
              L.latLng(driverLatLng[0], driverLatLng[1]),
              L.latLng(pickupLatLng[0], pickupLatLng[1]),
            ],
            show: false,
            addWaypoints: false,
            draggableWaypoints: false,
            fitSelectedRoutes: false,
            showAlternatives: false,
            routeWhileDragging: false,
            lineOptions: {
              styles: [{ color: "#3b82f6", weight: 5, opacity: 0.8 }],
              extendToWaypoints: true,
              missingRouteTolerance: 0,
            },
            createMarker: () => null,
          });

          // If OSRM errors once, allow a clean recreate next mode switch.
          control.on?.("routingerror", () => {
            try {
              map.current?.removeControl(control);
            } catch {
              // ignore
            }
            if (driverRoutingControl.current === control) {
              driverRoutingControl.current = null;
            }
          });

          driverRoutingControl.current = control.addTo(map.current);

          // Force initial route calculation - this fires EXACTLY ONCE
          driverRoutingControl.current.route?.();
          
          // Mark that we've drawn the initial blue route - prevent any further OSRM calls
          hasDrawnInitialBlueRouteRef.current = true;
        }
        // NOTE (Requirement 2): We intentionally do NOT call setWaypoints() or route() again
        // as driver moves. The blue line remains static while the car icon moves freely on top.
      }

      enableInteractions();
      return;
    }

    // ACTIVE RIDE MODE (PHASE 2): Show pickup -> dropoff route (driver mode and "arrived" passenger mode)
    // Driver marker continues moving while the red route remains static
    if (mode === "pickupToDropoff") {
      modeRef.current = mode;
      if (!pickupCoords || !dropoffCoords) {
        enableInteractions();
        return;
      }

      const pickupLatLng: L.LatLngTuple = [pickupCoords.latitude, pickupCoords.longitude];
      const dropoffLatLng: L.LatLngTuple = [dropoffCoords.latitude, dropoffCoords.longitude];

      // Create/update pickup marker
      if (!pickupMarkerRef.current) {
        pickupMarkerRef.current = L.marker(pickupLatLng, { icon: BLUE_ICON })
          .bindPopup("🔵 Pickup")
          .addTo(map.current);
      } else {
        pickupMarkerRef.current.setLatLng(pickupLatLng);
      }

      // Create/update dropoff marker
      if (!dropoffMarkerRef.current) {
        dropoffMarkerRef.current = L.marker(dropoffLatLng, { icon: RED_ICON })
          .bindPopup("🔴 Dropoff")
          .addTo(map.current);
      } else {
        dropoffMarkerRef.current.setLatLng(dropoffLatLng);
      }

      // Continue updating driver marker position during Phase 2 (Requirement 3)
      // The driver marker may have been preserved from Phase 1, or we create a new one
      if (driverLocation) {
        const driverLatLng: L.LatLngTuple = [driverLocation.latitude, driverLocation.longitude];
        if (!driverMarker.current) {
          driverMarker.current = L.marker(driverLatLng, {
            icon: GREEN_DRIVER_ICON,
            zIndexOffset: 1000,
          }).addTo(map.current);
          driverMarker.current.bindPopup("🚗 Driver - Trip in Progress");
        } else {
          driverMarker.current.setLatLng(driverLatLng);
        }
      }

      // Auto-fit bounds only once when entering pickup-to-dropoff mode
      const fitKey = `pickupToDropoff-${pickupCoords.latitude}-${dropoffCoords.latitude}`;
      if (hasAutoFittedRef.current !== fitKey) {
        const bounds = L.latLngBounds([pickupLatLng, dropoffLatLng]);
        map.current.fitBounds(bounds, {
          paddingTopLeft: [60, 60],
          paddingBottomRight: [60, 350],
          maxZoom: 16,
          animate: true,
          duration: 0.5,
        });
        hasAutoFittedRef.current = fitKey;
      }

      // ANTI-SPAM OSRM LOGIC (Requirement 2 - Phase 2):
      // The red route from pickup to dropoff is drawn EXACTLY ONCE when entering this mode.
      // We do NOT recalculate/update waypoints as driver moves.
      // Only the driver marker icon moves freely on top of the static red route line.
      if (!hasDrawnPhase2RedRouteRef.current && !routingControl.current) {
        const osrmRouter = routing.osrmv1({
          serviceUrl: "https://router.project-osrm.org/route/v1",
          profile: "driving",
        });

        const control = routing.control({
          router: osrmRouter,
          waypoints: [
            L.latLng(pickupLatLng[0], pickupLatLng[1]),
            L.latLng(dropoffLatLng[0], dropoffLatLng[1]),
          ],
          show: false,
          addWaypoints: false,
          draggableWaypoints: false,
          fitSelectedRoutes: false,
          showAlternatives: false,
          routeWhileDragging: false,
          lineOptions: {
            styles: [{ color: "#ef4444", weight: 5, opacity: 0.8 }],
            extendToWaypoints: true,
            missingRouteTolerance: 0,
          },
          createMarker: () => null,
        });

        // Apply bottom-sheet-safe fitBounds after route is calculated
        control.on?.("routesfound", () => {
          if (map.current) {
            const bounds = L.latLngBounds([pickupLatLng, dropoffLatLng]);
            map.current.fitBounds(bounds, {
              paddingTopLeft: [60, 60],
              paddingBottomRight: [60, 350],
              maxZoom: 16,
              animate: true,
              duration: 0.5,
            });
          }
        });

        // If OSRM errors once, allow a clean recreate next mode switch.
        control.on?.("routingerror", () => {
          try {
            map.current?.removeControl(control);
          } catch {
            // ignore
          }
          if (routingControl.current === control) {
            routingControl.current = null;
          }
        });

        routingControl.current = control.addTo(map.current);

        // Force initial route calculation - this fires EXACTLY ONCE
        routingControl.current.route?.();
        
        // Mark that we've drawn the Phase 2 red route - prevent any further OSRM calls
        hasDrawnPhase2RedRouteRef.current = true;
      }
      // NOTE (Requirement 3): We intentionally do NOT call setWaypoints() or route() again
      // as driver moves. The red line remains static while the car icon moves freely on top.

      enableInteractions();
      return;
    }

    // BOOKING MODE: original logic for ride request form
    modeRef.current = "booking";

    // Booking mode changes frequently (typing/selecting), so we rebuild overlays each time
    clearAllOverlays();

    const bounds: L.LatLngTuple[] = [];

    const hasPickup = !!selectedPickup;
    const hasDropoff = !!selectedDropoff;
    const isSelecting = !!focusedField;

    const markerColor = focusedField === "dropoff" ? "red" : "blue";
    const markerIcon = markerColor === "red" ? RED_ICON : BLUE_ICON;

    // Create new cluster group
    clusterGroup.current = L.markerClusterGroup({
      iconCreateFunction: (cluster) => createClusterIcon(cluster, markerColor),
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      maxClusterRadius: 50,
      spiderfyDistanceMultiplier: 1.5,
      disableClusteringAtZoom: 17,
    });

    // Case 1: Both selected - show exactly 2 pins + route
    if (hasPickup && hasDropoff && !isSelecting) {
      if (pickupLocation) {
        const latLng: L.LatLngTuple = [
          Number(pickupLocation.latitude),
          Number(pickupLocation.longitude),
        ];
        bounds.push(latLng);
        const marker = L.marker(latLng, { icon: BLUE_ICON }).bindPopup(
          `🔵 Pickup: ${pickupLocation.displayName}`,
        );
        clusterGroup.current.addLayer(marker);
      }
      if (dropoffLocation) {
        const latLng: L.LatLngTuple = [
          Number(dropoffLocation.latitude),
          Number(dropoffLocation.longitude),
        ];
        bounds.push(latLng);
        const marker = L.marker(latLng, { icon: RED_ICON }).bindPopup(
          `🔴 Dropoff: ${dropoffLocation.displayName}`,
        );
        clusterGroup.current.addLayer(marker);
      }

      // Draw route between pickup and dropoff
      if (pickupLocation && dropoffLocation) {
        const pickupLatLng: L.LatLngTuple = [
          Number(pickupLocation.latitude),
          Number(pickupLocation.longitude),
        ];
        const dropoffLatLng: L.LatLngTuple = [
          Number(dropoffLocation.latitude),
          Number(dropoffLocation.longitude),
        ];

        const osrmRouter = routing.osrmv1({
          serviceUrl: "https://router.project-osrm.org/route/v1",
          profile: "driving",
        });

        const control = routing.control({
          router: osrmRouter,
          waypoints: [
            L.latLng(pickupLatLng[0], pickupLatLng[1]),
            L.latLng(dropoffLatLng[0], dropoffLatLng[1]),
          ],
          show: false,
          addWaypoints: false,
          draggableWaypoints: false,
          // We handle auto-fit ourselves (with bottom-sheet padding)
          // to avoid Leaflet Routing Machine re-centering behind the UI.
          fitSelectedRoutes: false,
          showAlternatives: false,
          routeWhileDragging: false,
          lineOptions: {
            styles: [{ color: "#ef4444", weight: 5, opacity: 0.8 }],
            extendToWaypoints: true,
            missingRouteTolerance: 0,
          },
          createMarker: () => null,
        });

        // Apply bottom-sheet-safe fitBounds after route is calculated
        control.on?.("routesfound", () => {
          if (map.current) {
            const routeBounds = L.latLngBounds([pickupLatLng, dropoffLatLng]);
            map.current.fitBounds(routeBounds, {
              paddingTopLeft: [60, 60],
              paddingBottomRight: [60, 350],
              maxZoom: 16,
              animate: true,
              duration: 0.5,
            });
          }
        });

        routingControl.current = control.addTo(map.current);

        const routingContainer = document.querySelector(
          ".leaflet-routing-container",
        );
        if (routingContainer) {
          (routingContainer as HTMLElement).style.display = "none";
        }
      }
    }
    // Case 2: Only pickup selected
    else if (hasPickup && !hasDropoff && !isSelecting) {
      if (pickupLocation) {
        const latLng: L.LatLngTuple = [
          Number(pickupLocation.latitude),
          Number(pickupLocation.longitude),
        ];
        bounds.push(latLng);
        const marker = L.marker(latLng, { icon: BLUE_ICON }).bindPopup(
          `🔵 Pickup: ${pickupLocation.displayName}`,
        );
        clusterGroup.current.addLayer(marker);
      }
    }
    // Case 3: Only dropoff selected
    else if (!hasPickup && hasDropoff && !isSelecting) {
      if (dropoffLocation) {
        const latLng: L.LatLngTuple = [
          Number(dropoffLocation.latitude),
          Number(dropoffLocation.longitude),
        ];
        bounds.push(latLng);
        const marker = L.marker(latLng, { icon: RED_ICON }).bindPopup(
          `🔴 Dropoff: ${dropoffLocation.displayName}`,
        );
        clusterGroup.current.addLayer(marker);
      }
    }
    // Case 4: Currently selecting - show all available pins
    else if (isSelecting) {
      locations.forEach((location) => {
        const latLng: L.LatLngTuple = [
          Number(location.latitude),
          Number(location.longitude),
        ];
        bounds.push(latLng);

        const marker = L.marker(latLng, { icon: markerIcon }).bindPopup(
          location.displayName,
        );

        marker.on("click", () => {
          if (onLocationSelect) {
            onLocationSelect(location.name);
          }
        });

        marker.on("mouseover", () => {
          marker.openPopup();
        });

        clusterGroup.current!.addLayer(marker);
      });
    }

    map.current.addLayer(clusterGroup.current);

    // Auto-fit bounds only once per unique selection combination
    const boundsKey = `booking-${selectedPickup || ''}-${selectedDropoff || ''}-${focusedField || ''}`;
    if (bounds.length > 0 && hasAutoFittedRef.current !== boundsKey) {
      if (bounds.length > 1) {
        const latLngBounds = L.latLngBounds(bounds);
        map.current.fitBounds(latLngBounds, {
          paddingTopLeft: [60, 60],
          paddingBottomRight: [60, 350],
          maxZoom: 16,
          animate: true,
          duration: 0.5,
        });
      } else if (bounds.length === 1) {
        map.current.setView(bounds[0], 15, { animate: true, duration: 0.5 });
      }
      hasAutoFittedRef.current = boundsKey;
    } else if (bounds.length === 0 && hasAutoFittedRef.current !== 'default') {
      map.current.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true, duration: 0.5 });
      hasAutoFittedRef.current = 'default';
    }

    enableInteractions();
  }, [
    locations,
    focusedField,
    selectedPickup,
    selectedDropoff,
    onLocationSelect,
    createClusterIcon,
    pickupCoords,
    dropoffCoords,
    showDriverToPickup,
    showPickupToDropoff,
    pickupLocation,
    dropoffLocation,
    driverLocation,
  ]);

  return (
    <>
      <style>{`
        .leaflet-routing-container {
          display: none !important;
        }
        @keyframes pulse {
          0% {
            box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.7);
          }
          70% {
            box-shadow: 0 0 0 15px rgba(34, 197, 94, 0);
          }
          100% {
            box-shadow: 0 0 0 0 rgba(34, 197, 94, 0);
          }
        }
      `}</style>
      <div
        ref={mapContainer}
        className="fixed inset-0 z-0 w-full h-full"
      />
    </>
  );
});

LiveMap.displayName = "LiveMap";

export default LiveMap;
