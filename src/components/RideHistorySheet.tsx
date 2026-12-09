import { useEffect, useState } from "react";
import { History, MapPin, Navigation, Bike, Car, CheckCircle } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";

interface Ride {
  id: string;
  pickup: string;
  dropoff: string;
  final_price: number | null;
  offered_price: number;
  vehicle_type: string | null;
  created_at: string;
  passenger_id: string;
  driver_id: string | null;
}

interface RideHistorySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profileId: string | null;
}

const RideHistorySheet = ({ open, onOpenChange, profileId }: RideHistorySheetProps) => {
  const [rides, setRides] = useState<Ride[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (open && profileId) {
      fetchCompletedRides();
    }
  }, [open, profileId]);

  const fetchCompletedRides = async () => {
    if (!profileId) return;

    setLoading(true);
    const { data, error } = await supabase
      .from("rides")
      .select("*")
      .eq("status", "completed")
      .or(`passenger_id.eq.${profileId},driver_id.eq.${profileId}`)
      .order("created_at", { ascending: false });

    if (!error && data) {
      setRides(data);
    }
    setLoading(false);
  };

  const getVehicleIcon = (vehicleType: string | null) => {
    switch (vehicleType) {
      case "car":
        return <Car className="h-5 w-5" />;
      case "rickshaw":
        return <Car className="h-5 w-5" />;
      default:
        return <Bike className="h-5 w-5" />;
    }
  };

  const getRoleLabel = (ride: Ride) => {
    if (ride.driver_id === profileId) {
      return { label: "Drive", color: "bg-blue-100 text-blue-700" };
    }
    return { label: "Trip", color: "bg-purple-100 text-purple-700" };
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="page-sheet flex w-full flex-col gap-0 p-0 sm:max-w-[400px]">
        <SheetHeader className="page-sheet-heading bg-primary text-primary-foreground">
          <SheetTitle className="text-primary-foreground flex items-center gap-2">
            <History className="h-5 w-5" />
            Ride History
          </SheetTitle>
        </SheetHeader>

        <div className="page-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-pulse text-muted-foreground">Loading...</div>
            </div>
          ) : rides.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
                <History className="h-8 w-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground font-medium">No completed rides yet</p>
              <p className="text-sm text-muted-foreground/70 mt-1">
                Your completed rides will appear here
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {rides.map((ride) => {
                const role = getRoleLabel(ride);
                const price = ride.final_price || ride.offered_price;

                return (
                  <div
                    key={ride.id}
                    className="bg-card border border-border rounded-xl p-4 shadow-sm"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {format(new Date(ride.created_at), "MMM d")}
                        </span>
                        <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                          {getVehicleIcon(ride.vehicle_type)}
                        </div>
                      </div>
                      <Badge variant="outline" className={role.color}>
                        {role.label}
                      </Badge>
                    </div>

                    {/* Route */}
                    <div className="space-y-2 mb-3">
                      <div className="flex items-start gap-2">
                        <MapPin className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                        <span className="text-sm text-foreground line-clamp-1">
                          {ride.pickup}
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Navigation className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                        <span className="text-sm text-foreground line-clamp-1">
                          {ride.dropoff}
                        </span>
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-3 border-t border-border">
                      <span className="font-bold text-primary text-lg">
                        {price} PKR
                      </span>
                      <Badge className="bg-green-100 text-green-700 hover:bg-green-100">
                        <CheckCircle className="h-3 w-3 mr-1" />
                        Completed
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default RideHistorySheet;
