import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useLocations } from "@/hooks/useLocations";
import { getPublicErrorMessage } from "@/lib/errorUtils";
import muetLogo from "@/assets/app-logo.png";

const VEHICLE_TYPES = [
  { value: "bike", label: "Bike", icon: "🏍️" },
  { value: "rickshaw", label: "Rickshaw", icon: "🛺" },
  { value: "car", label: "Car", icon: "🚗" },
];

interface RideRequestFormProps {
  profileId: string | null;
  userGender?: string | null;
  onPickupFocus?: () => void;
  onDropoffFocus?: () => void;
  onFieldBlur?: () => void;
  selectedLocation?: string | null;
  focusedField?: "pickup" | "dropoff" | null;
}

const RideRequestForm = ({
  profileId,
  userGender,
  onPickupFocus,
  onDropoffFocus,
  onFieldBlur,
  selectedLocation,
  focusedField,
}: RideRequestFormProps) => {
  const [rideType, setRideType] = useState<"campus" | "city">("campus");
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [femaleOnly, setFemaleOnly] = useState(false);
  const [fare, setFare] = useState("");
  const [vehicleType, setVehicleType] = useState("bike");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const { locations, loading: locationsLoading } = useLocations(rideType);

  // Reset pickup/dropoff when switching ride type
  useEffect(() => {
    setPickup("");
    setDropoff("");
  }, [rideType]);

  // Handle location selection from map
  useEffect(() => {
    if (selectedLocation && focusedField) {
      if (focusedField === "pickup") {
        setPickup(selectedLocation);
      } else if (focusedField === "dropoff") {
        setDropoff(selectedLocation);
      }
    }
  }, [selectedLocation, focusedField]);

  const handleSubmit = async () => {
    if (!profileId) {
      toast({
        title: "Please login first",
        description: "You need to be logged in to request a ride",
        variant: "destructive",
      });
      return;
    }

    if (!pickup || !dropoff || !fare) {
      toast({
        title: "Missing information",
        description: "Please fill in all required fields",
        variant: "destructive",
      });
      return;
    }

    if (pickup === dropoff) {
      toast({
        title: "Invalid selection",
        description: "Pickup and dropoff locations must be different",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      // Check for existing active ride (One Active Ride Policy)
      const { data: existingRides, error: checkError } = await supabase
        .from("rides")
        .select("id")
        .eq("passenger_id", profileId)
        .in("status", ["pending", "negotiating", "accepted"]);

      if (checkError) throw checkError;

      if (existingRides && existingRides.length > 0) {
        toast({
          title: "Active ride exists",
          description: "Please complete or cancel your current ride before requesting a new one",
          variant: "destructive",
        });
        setLoading(false);
        return;
      }

      const { error } = await supabase.from("rides").insert({
        passenger_id: profileId,
        type: rideType,
        pickup, // Store the actual DB name
        dropoff, // Store the actual DB name
        offered_price: parseFloat(fare),
        gender_filter: femaleOnly,
        vehicle_type: vehicleType,
        note: note.trim() || null,
        status: "pending",
      });

      if (error) throw error;

      toast({
        title: "Ride requested!",
        description: "Waiting for drivers to respond...",
      });

      // Reset form
      setPickup("");
      setDropoff("");
      setFare("");
      setFemaleOnly(false);
      setVehicleType("bike");
      setNote("");
    } catch (error: any) {
      console.error("Ride request error:", error);
      toast({
        title: "Error",
        description: getPublicErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  // Get display name for the currently selected value
  const getDisplayName = (name: string): string => {
    const loc = locations.find((l) => l.name === name);
    return loc?.displayName || name;
  };

  return (
    <div className="space-y-5">
      {/* Request a Ride Header */}
      <div className="flex items-center gap-2">
        <img src={muetLogo} alt="MUET" className="h-8 w-8 object-contain" />
        <h2 className="text-lg font-bold text-foreground">Request a Ride</h2>
      </div>

      <Tabs value={rideType} onValueChange={(v) => setRideType(v as "campus" | "city")}>
        <TabsList className="grid w-full grid-cols-2 bg-muted rounded-2xl p-1 h-auto">
          <TabsTrigger
            value="campus"
            className="rounded-xl py-3 text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Campus Ride
          </TabsTrigger>
          <TabsTrigger
            value="city"
            className="rounded-xl py-3 text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            City Commute
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="pickup" className="text-xs text-muted-foreground uppercase tracking-wide">
            Pickup
          </Label>
          <Select
            value={pickup}
            onValueChange={setPickup}
            onOpenChange={(open) => {
              if (open) onPickupFocus?.();
              else onFieldBlur?.();
            }}
          >
            <SelectTrigger id="pickup" className="h-12 rounded-xl">
              <SelectValue placeholder={locationsLoading ? "Loading..." : "Select pickup location"}>
                {pickup && getDisplayName(pickup)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-background border shadow-lg z-50">
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.name}>
                  {loc.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="dropoff" className="text-xs text-muted-foreground uppercase tracking-wide">
            Dropoff
          </Label>
          <Select
            value={dropoff}
            onValueChange={setDropoff}
            onOpenChange={(open) => {
              if (open) onDropoffFocus?.();
              else onFieldBlur?.();
            }}
          >
            <SelectTrigger id="dropoff" className="h-12 rounded-xl">
              <SelectValue placeholder={locationsLoading ? "Loading..." : "Select dropoff location"}>
                {dropoff && getDisplayName(dropoff)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-background border shadow-lg z-50">
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.name}>
                  {loc.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="vehicle" className="text-xs text-muted-foreground uppercase tracking-wide">
            Vehicle Type
          </Label>
          <Select value={vehicleType} onValueChange={setVehicleType}>
            <SelectTrigger id="vehicle" className="h-12 rounded-xl">
              <SelectValue placeholder="Select vehicle" />
            </SelectTrigger>
            <SelectContent className="bg-background border shadow-lg z-50">
              {VEHICLE_TYPES.map((v) => (
                <SelectItem key={v.value} value={v.value}>
                  <span className="flex items-center gap-2">
                    <span>{v.icon}</span>
                    <span>{v.label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {userGender?.toLowerCase() !== "male" && (
          <div className="flex items-center justify-between py-2">
            <div className="flex items-center gap-2">
              <span className="text-lg">👩</span>
              <Label htmlFor="female-only" className="text-sm font-medium">
                Female Only
              </Label>
            </div>
            <Switch
              id="female-only"
              checked={femaleOnly}
              onCheckedChange={setFemaleOnly}
              className="data-[state=checked]:bg-female"
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="fare" className="text-xs text-muted-foreground uppercase tracking-wide">
            Offer your fare (PKR)
          </Label>
          <Input
            id="fare"
            type="number"
            placeholder="Enter Amount"
            value={fare}
            onChange={(e) => setFare(e.target.value)}
            className="h-12 rounded-xl text-lg font-semibold placeholder:font-normal placeholder:text-muted-foreground/50"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="note" className="text-xs text-muted-foreground uppercase tracking-wide">
            Note for Driver (Optional)
          </Label>
          <Textarea
            id="note"
            placeholder="E.g., Waiting near HBL Bank..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-xl resize-none"
            rows={2}
          />
        </div>
      </div>

      <Button
        onClick={handleSubmit}
        disabled={loading || !profileId || locationsLoading}
        className="w-full h-14 rounded-2xl text-base font-bold bg-primary hover:bg-primary/90 text-primary-foreground"
      >
        {loading ? "Requesting..." : `Find ${rideType === "campus" ? "Campus" : "City"} Ride`}
      </Button>
    </div>
  );
};

export default RideRequestForm;
