import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowRight, Phone, MessageCircle } from "lucide-react";
import RideChatSheet from "./RideChatSheet";
import NegotiationPanel from "./NegotiationPanel";
import BidCountdown from "./BidCountdown";
import { formatNameWithDept } from "@/lib/utils";
import { useUnseenRideChatMessages } from "@/hooks/useUnseenRideChatMessages";

const VEHICLE_ICONS: Record<string, string> = {
  bike: "🏍️",
  rickshaw: "🛺",
  car: "🚗",
};

interface RideCardProps {
  ride: {
    id: string;
    type: string;
    pickup: string;
    dropoff: string;
    offered_price: number;
    final_price?: number;
    gender_filter: boolean;
    status: string;
    vehicle_type?: string;
    note?: string;
    passenger?: {
      full_name: string;
      phone: string;
      department?: string;
    };
    driver?: {
      full_name: string;
      phone: string;
      department?: string;
    };
  };
  isDriverView: boolean;
  onAccept?: (rideId: string, price: number) => void;
  onBid?: (rideId: string, price: number) => void;
  onComplete?: (rideId: string) => void;
  currentProfileId?: string;
  onOpenChat?: (rideId: string, otherPersonName: string) => void;
  bids?: Array<{
    id: string;
    counter_price: number;
    driver_id: string;
    status: string;
    created_at?: string;
    driver?: {
      full_name: string;
      phone: string;
      department?: string;
    };
  }>;
  onAcceptBid?: (bidId: string, rideId: string, driverId: string) => void;
  onDeclineBid?: (bidId: string) => void;
  onPassengerCounter?: (rideId: string, price: number) => void;
}

const RideCard = ({
  ride,
  isDriverView,
  onAccept,
  onBid,
  onComplete,
  currentProfileId,
  onOpenChat,
  bids = [],
  onAcceptBid,
  onDeclineBid,
  onPassengerCounter,
}: RideCardProps) => {
  const [isNegotiating, setIsNegotiating] = useState(false);
  
  const isFemaleOnly = ride.gender_filter;
  const isAccepted = ride.status === "accepted";
  const isNegotiatingStatus = ride.status === "negotiating";
  const pendingBids = bids.filter((b) => b.status === "pending");
  const latestBid = pendingBids.length > 0 
    ? pendingBids.reduce((latest, bid) => 
        !latest || (bid.created_at && latest.created_at && new Date(bid.created_at) > new Date(latest.created_at)) 
          ? bid : latest
      , pendingBids[0])
    : null;
  const vehicleIcon = VEHICLE_ICONS[ride.vehicle_type || "bike"] || "🏍️";
  
  // Track unseen messages for this ride's chat
  const { unseenCount } = useUnseenRideChatMessages(
    isAccepted ? ride.id : undefined,
    currentProfileId
  );

  return (
    <div
      className={`ride-card animate-fade-in ${
        isFemaleOnly ? "ride-card-female" : ""
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="h-10 w-10 shrink-0 rounded-full bg-muted flex items-center justify-center text-lg">
            {vehicleIcon}
          </div>
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="font-semibold text-foreground">
              {ride.type === "campus" ? "Campus Ride" : "City Commute"}
            </p>
            <p className="text-sm text-muted-foreground">
              {formatNameWithDept(ride.passenger?.full_name || "Anonymous", ride.passenger?.department)}
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          {isFemaleOnly && (
            <span className="badge-female flex items-center gap-1">
              👩 Female Only
            </span>
          )}
          <span className="text-xs text-muted-foreground capitalize">
            {ride.vehicle_type || "bike"}
          </span>
        </div>
      </div>

      {/* Route */}
      <div className="flex items-center gap-2 text-sm mb-3">
        <span className="font-medium text-foreground">{ride.pickup}</span>
        <ArrowRight className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium text-foreground">{ride.dropoff}</span>
      </div>

      {/* Note for driver */}
      {ride.note && (
        <div className="bg-muted/50 rounded-lg p-2 mb-3">
          <p className="text-xs text-muted-foreground">📝 {ride.note}</p>
        </div>
      )}

      {/* Price */}
      <p className="text-sm text-muted-foreground mb-4">
        Offer <span className="font-bold text-foreground">{ride.offered_price} PKR</span>
      </p>

      {/* Actions */}
      {isAccepted ? (
        <div className="space-y-3">
          {/* Show final agreed price */}
          <div className="bg-green-500/10 rounded-xl p-3 text-center mb-2">
            <p className="text-xs text-muted-foreground">Agreed Fare</p>
            <p className="text-xl font-bold text-green-600">
              {ride.final_price || ride.offered_price} PKR
            </p>
          </div>
          <div className="bg-primary/10 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="text-sm font-medium text-primary">Ride Active</p>
              <p className="text-xs text-muted-foreground">
                {isDriverView 
                  ? formatNameWithDept(ride.passenger?.full_name || "", ride.passenger?.department)
                  : formatNameWithDept(ride.driver?.full_name || "", ride.driver?.department)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {onOpenChat && (
                <button
                  type="button"
                  aria-label="Open ride chat"
                  onClick={() => onOpenChat(ride.id, isDriverView ? formatNameWithDept(ride.passenger?.full_name || "Passenger", ride.passenger?.department) : formatNameWithDept(ride.driver?.full_name || "Driver", ride.driver?.department))}
                  className="relative grid h-11 w-11 place-items-center bg-muted text-foreground rounded-xl hover:bg-muted/80 transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  {unseenCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center px-1">
                      {unseenCount > 99 ? "99+" : unseenCount}
                    </span>
                  )}
                </button>
              )}
              <a
                href={`tel:${isDriverView ? ride.passenger?.phone : ride.driver?.phone}`}
                className="flex min-h-11 items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-xl font-semibold text-sm"
              >
                <Phone className="h-4 w-4" />
                Call
              </a>
            </div>
          </div>
          {isDriverView && onComplete && (
            <Button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                console.log("Complete Ride button clicked for ride:", ride.id);
                onComplete(ride.id);
              }}
              className="w-full bg-green-600 hover:bg-green-700 text-white rounded-xl h-10 font-semibold relative z-50"
            >
              ✅ Complete Ride
            </Button>
          )}
        </div>
      ) : isDriverView ? (
        /* Driver view - show negotiation panel */
        isNegotiating ? (
          <NegotiationPanel
            currentPrice={ride.offered_price}
            latestOfferPrice={ride.offered_price}
            onSendOffer={(price) => {
              onBid?.(ride.id, price);
              setIsNegotiating(false);
            }}
            onAccept={() => onAccept?.(ride.id, ride.offered_price)}
            showDecline={false}
          />
        ) : (
          <div className="space-y-2">
            <Button
              onClick={() => onAccept?.(ride.id, ride.offered_price)}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl h-10 font-semibold"
            >
              Accept @ {ride.offered_price} PKR
            </Button>
            <Button
              onClick={() => setIsNegotiating(true)}
              variant="secondary"
              className="w-full bg-counter hover:bg-counter/80 text-counter-foreground rounded-xl h-10 font-semibold"
            >
              Counter Offer
            </Button>
          </div>
        )
      ) : (
        /* Passenger view - show bids with negotiation capability */
        pendingBids.length > 0 ? (
          <div className="space-y-3">
            {pendingBids.map((bid) => (
              <div key={bid.id} className="space-y-2">
                <div className="bg-muted/50 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-medium text-sm">{formatNameWithDept(bid.driver?.full_name || "", bid.driver?.department)}</p>
                    <div className="flex items-center gap-2">
                      {bid.created_at && <BidCountdown createdAt={bid.created_at} />}
                      <span className="text-xs text-muted-foreground">Driver's offer</span>
                    </div>
                  </div>
                  <NegotiationPanel
                    currentPrice={ride.offered_price}
                    latestOfferPrice={bid.counter_price}
                    isNewOffer={true}
                    onSendOffer={(price) => onPassengerCounter?.(ride.id, price)}
                    onAccept={() => onAcceptBid?.(bid.id, ride.id, bid.driver_id)}
                    onDecline={() => onDeclineBid?.(bid.id)}
                    showDecline={true}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : null
      )}
    </div>
  );
};

export default RideCard;
