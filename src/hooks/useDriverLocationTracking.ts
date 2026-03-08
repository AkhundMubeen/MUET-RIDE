import { useEffect, useRef, useCallback, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface UseDriverLocationTrackingProps {
  rideId: string | null;
  driverId: string | null;
  isDriver: boolean;
  enabled: boolean;
}

export interface DriverLocationState {
  latitude: number;
  longitude: number;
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

// Throttle interval: only update DB every 5 seconds
const THROTTLE_MS = 5000;
// Only update if moved more than 10 meters
const MIN_DISTANCE_METERS = 10;

export function useDriverLocationTracking({
  rideId,
  driverId,
  isDriver,
  enabled,
}: UseDriverLocationTrackingProps) {
  const { toast } = useToast();
  const watchIdRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);
  const lastCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  
  // Track the driver's current location for map display
  const [currentLocation, setCurrentLocation] = useState<DriverLocationState | null>(null);

  const updateLocation = useCallback(
    async (latitude: number, longitude: number) => {
      if (!rideId || !driverId) return;

      // Always update the local state for map display
      setCurrentLocation({ latitude, longitude });

      const now = Date.now();
      
      // Throttle: Skip DB update if less than 5 seconds since last update
      if (now - lastUpdateRef.current < THROTTLE_MS) {
        return;
      }

      // Distance check: Skip DB update if moved less than 10 meters
      if (lastCoordsRef.current) {
        const distance = calculateDistance(
          lastCoordsRef.current.lat,
          lastCoordsRef.current.lng,
          latitude,
          longitude
        );
        if (distance < MIN_DISTANCE_METERS) {
          return;
        }
      }

      try {
        const { error } = await supabase
          .from("driver_locations")
          .upsert(
            {
              ride_id: rideId,
              driver_id: driverId,
              latitude,
              longitude,
            },
            {
              onConflict: "ride_id",
            }
          );

        if (error) {
          console.error("Error updating driver location:", error);
        } else {
          // Update refs only on successful DB update
          lastUpdateRef.current = now;
          lastCoordsRef.current = { lat: latitude, lng: longitude };
        }
      } catch (err) {
        console.error("Failed to update location:", err);
      }
    },
    [rideId, driverId]
  );

  const startTracking = useCallback(() => {
    if (!navigator.geolocation) {
      toast({
        title: "Geolocation not supported",
        description: "Your browser doesn't support location tracking",
        variant: "destructive",
      });
      return;
    }

    // Reset throttle state
    lastUpdateRef.current = 0;
    lastCoordsRef.current = null;

    // Get initial position immediately
    navigator.geolocation.getCurrentPosition(
      (position) => {
        updateLocation(position.coords.latitude, position.coords.longitude);
      },
      (error) => {
        console.error("Error getting initial position:", error);
      },
      { enableHighAccuracy: true }
    );

    // Watch position - throttling is handled in updateLocation
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        updateLocation(position.coords.latitude, position.coords.longitude);
      },
      (error) => {
        console.error("Error watching position:", error);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 3000, // Accept cached positions up to 3 seconds old
      }
    );
  }, [updateLocation, toast]);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    // Reset state
    lastUpdateRef.current = 0;
    lastCoordsRef.current = null;
    setCurrentLocation(null);
  }, []);

  useEffect(() => {
    if (enabled && isDriver && rideId && driverId) {
      startTracking();
    } else {
      stopTracking();
    }

    return () => {
      stopTracking();
    };
  }, [enabled, isDriver, rideId, driverId, startTracking, stopTracking]);

  return { startTracking, stopTracking, currentLocation };
}
