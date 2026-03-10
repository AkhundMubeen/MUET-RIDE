import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNotificationAlerts } from "@/hooks/useNotificationAlerts";

interface DriverLocation {
  latitude: number;
  longitude: number;
  updated_at: string;
}

interface UseDriverLocationSubscriptionProps {
  rideId: string | null;
  pickupLocation: { latitude: number; longitude: number } | null;
  driverName: string | null;
  enabled: boolean;
}

// Calculate distance between two points in meters using Haversine formula
function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

// Throttle state updates to prevent excessive re-renders
const LOCATION_UPDATE_THROTTLE_MS = 2000;

export function useDriverLocationSubscription({
  rideId,
  pickupLocation,
  driverName,
  enabled,
}: UseDriverLocationSubscriptionProps) {
  const { toast } = useToast();
  const { triggerAlert } = useNotificationAlerts();
  const [driverLocation, setDriverLocation] = useState<DriverLocation | null>(null);
  const [hasArrived, setHasArrived] = useState(false);
  const lastUpdateTimeRef = useRef<number>(0);
  const pendingLocationRef = useRef<DriverLocation | null>(null);
  const throttleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Throttled location update
  const updateDriverLocation = useCallback((newLocation: DriverLocation) => {
    const now = Date.now();
    const timeSinceLastUpdate = now - lastUpdateTimeRef.current;

    if (timeSinceLastUpdate >= LOCATION_UPDATE_THROTTLE_MS) {
      // Update immediately
      setDriverLocation(newLocation);
      lastUpdateTimeRef.current = now;
      pendingLocationRef.current = null;
    } else {
      // Store for later and schedule update
      pendingLocationRef.current = newLocation;
      
      if (!throttleTimeoutRef.current) {
        throttleTimeoutRef.current = setTimeout(() => {
          if (pendingLocationRef.current) {
            setDriverLocation(pendingLocationRef.current);
            lastUpdateTimeRef.current = Date.now();
            pendingLocationRef.current = null;
          }
          throttleTimeoutRef.current = null;
        }, LOCATION_UPDATE_THROTTLE_MS - timeSinceLastUpdate);
      }
    }
  }, []);

  // Fetch initial location
  const fetchLocation = useCallback(async () => {
    if (!rideId) return;

    const { data, error } = await supabase
      .from("driver_locations")
      .select("latitude, longitude, updated_at")
      .eq("ride_id", rideId)
      .maybeSingle();

    if (error) {
      console.error("Error fetching driver location:", error);
      return;
    }

    if (data) {
      const location = {
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
        updated_at: data.updated_at,
      };
      setDriverLocation(location);
      lastUpdateTimeRef.current = Date.now();
    }
  }, [rideId]);

  // Check if driver has arrived
  useEffect(() => {
    if (!driverLocation || !pickupLocation || hasArrived) return;

    const distance = calculateDistance(
      driverLocation.latitude,
      driverLocation.longitude,
      pickupLocation.latitude,
      pickupLocation.longitude
    );

    // If driver is within 50 meters of pickup, trigger arrival
    if (distance <= 50) {
      setHasArrived(true);
      triggerAlert("arrived");
      toast({
        title: `${driverName || "Driver"} Arrived! 🚗`,
        description: "Your driver has arrived at the pickup location",
      });
    }
  }, [driverLocation, pickupLocation, hasArrived, driverName, toast, triggerAlert]);

  // Subscribe to realtime updates
  useEffect(() => {
    if (!enabled || !rideId) {
      setDriverLocation(null);
      setHasArrived(false);
      return;
    }

    // Fetch initial location
    fetchLocation();

    // Subscribe to realtime updates
    const channel = supabase
      .channel(`driver-location-${rideId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "driver_locations",
          filter: `ride_id=eq.${rideId}`,
        },
        (payload) => {
          if (payload.new && typeof payload.new === "object" && "latitude" in payload.new) {
            const newData = payload.new as {
              latitude: number;
              longitude: number;
              updated_at: string;
            };
            updateDriverLocation({
              latitude: Number(newData.latitude),
              longitude: Number(newData.longitude),
              updated_at: newData.updated_at,
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      // Clear pending throttle timeout
      if (throttleTimeoutRef.current) {
        clearTimeout(throttleTimeoutRef.current);
        throttleTimeoutRef.current = null;
      }
    };
  }, [enabled, rideId, fetchLocation, updateDriverLocation]);

  return { driverLocation, hasArrived };
}
