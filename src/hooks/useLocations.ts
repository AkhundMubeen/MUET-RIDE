import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface Location {
  id: string;
  name: string;
  type: "campus" | "city";
  latitude: number;
  longitude: number;
}

export interface DisplayLocation {
  id: string;
  name: string;           // Original DB name (for storing in rides)
  displayName: string;    // Transformed name for UI display
  latitude: number;
  longitude: number;
}

// Transform campus names for Campus Ride tab display
const getCampusDisplayName = (name: string): string => {
  switch (name) {
    case "Muet-Main Gate":
      return "Main Gate";
    case "Muet-(CL)":
      return "Library / CL";
    case "Muet-(CC)":
      return "Cafeteria / CC";
    default:
      return name;
  }
};

// Campus locations allowed in City Commute tab
const CITY_TAB_CAMPUS_ALLOWED = ["Muet-Main Gate", "Muet-(CL)", "Muet-(CC)"];

export const useLocations = (rideType: "campus" | "city") => {
  const [allLocations, setAllLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch all locations from database
  useEffect(() => {
    const fetchLocations = async () => {
      try {
        const { data, error } = await supabase
          .from("locations")
          .select("*")
          .order("name");

        if (error) throw error;

        setAllLocations(data as Location[]);
      } catch (err: any) {
        console.error("Error fetching locations:", err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchLocations();
  }, []);

  // Filter and transform locations based on ride type
  const filteredLocations: DisplayLocation[] = useMemo(() => {
    if (rideType === "campus") {
      // Campus Ride: Only campus locations
      return allLocations
        .filter((loc) => loc.type === "campus")
        .map((loc) => ({
          id: loc.id,
          name: loc.name,
          displayName: getCampusDisplayName(loc.name),
          latitude: loc.latitude,
          longitude: loc.longitude,
        }));
    } else {
      // City Commute: All city locations + 3 specific campus locations
      const cityLocations = allLocations.filter((loc) => loc.type === "city");
      const allowedCampusLocations = allLocations.filter(
        (loc) => loc.type === "campus" && CITY_TAB_CAMPUS_ALLOWED.includes(loc.name)
      );

      return [...allowedCampusLocations, ...cityLocations].map((loc) => ({
        id: loc.id,
        name: loc.name,
        displayName: loc.name, // Keep original name with Muet- prefix for city tab
        latitude: loc.latitude,
        longitude: loc.longitude,
      }));
    }
  }, [allLocations, rideType]);

  // Get location by name (for map marker clicks)
  const getLocationByName = (name: string): DisplayLocation | undefined => {
    return filteredLocations.find((loc) => loc.name === name);
  };

  // Get location by display name (for reverse lookup)
  const getLocationByDisplayName = (displayName: string): DisplayLocation | undefined => {
    return filteredLocations.find((loc) => loc.displayName === displayName);
  };

  return {
    locations: filteredLocations,
    allLocations,
    loading,
    error,
    getLocationByName,
    getLocationByDisplayName,
  };
};
