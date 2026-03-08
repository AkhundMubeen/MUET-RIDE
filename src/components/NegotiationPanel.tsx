import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface NegotiationPanelProps {
  currentPrice: number;
  onSendOffer: (price: number) => void;
  onAccept: () => void;
  onDecline?: () => void;
  isLoading?: boolean;
  showDecline?: boolean;
  latestOfferPrice?: number;
  isNewOffer?: boolean;
}

const QUICK_AMOUNTS = [80, 100, 120];

const NegotiationPanel = ({
  currentPrice,
  onSendOffer,
  onAccept,
  onDecline,
  isLoading = false,
  showDecline = true,
  latestOfferPrice,
  isNewOffer = false,
}: NegotiationPanelProps) => {
  const [customAmount, setCustomAmount] = useState<string>("");

  const handleQuickSelect = (amount: number) => {
    setCustomAmount(amount.toString());
  };

  const handleSendOffer = () => {
    const amount = parseInt(customAmount);
    if (amount && amount > 0) {
      onSendOffer(amount);
      setCustomAmount("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSendOffer();
    }
  };

  return (
    <div className="space-y-3">
      {/* Show latest offer highlight */}
      {latestOfferPrice && (
        <div className={`rounded-xl p-3 text-center ${isNewOffer ? "bg-primary/20 border-2 border-primary animate-pulse" : "bg-muted"}`}>
          <p className="text-xs text-muted-foreground mb-1">
            {isNewOffer ? "🔔 New Offer!" : "Current Offer"}
          </p>
          <p className="text-xl font-bold text-foreground">{latestOfferPrice} PKR</p>
        </div>
      )}

      {/* Accept / Decline buttons for current offer */}
      <div className="flex gap-2">
        <Button
          onClick={onAccept}
          disabled={isLoading}
          className="flex-1 bg-green-600 hover:bg-green-700 text-white rounded-xl h-10 font-semibold"
        >
          ✓ Accept {latestOfferPrice ? `@ ${latestOfferPrice}` : `@ ${currentPrice}`}
        </Button>
        {showDecline && onDecline && (
          <Button
            onClick={onDecline}
            disabled={isLoading}
            variant="outline"
            className="rounded-xl h-10"
          >
            ✗ Decline
          </Button>
        )}
      </div>

      {/* Divider */}
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-muted-foreground/20" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="bg-card px-2 text-muted-foreground">or counter offer</span>
        </div>
      </div>

      {/* Quick select chips */}
      <div className="flex gap-2 flex-wrap">
        {QUICK_AMOUNTS.map((amount) => (
          <button
            key={amount}
            onClick={() => handleQuickSelect(amount)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              customAmount === amount.toString()
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            {amount} PKR
          </button>
        ))}
      </div>

      {/* Custom amount input */}
      <div className="flex gap-2">
        <Input
          type="number"
          placeholder="Enter custom fare..."
          value={customAmount}
          onChange={(e) => setCustomAmount(e.target.value)}
          onKeyDown={handleKeyDown}
          className="flex-1 rounded-xl h-10"
          min={1}
        />
        <Button
          onClick={handleSendOffer}
          disabled={!customAmount || parseInt(customAmount) <= 0 || isLoading}
          className="bg-counter hover:bg-counter/80 text-counter-foreground rounded-xl h-10 font-semibold px-4"
        >
          Send Offer
        </Button>
      </div>
    </div>
  );
};

export default NegotiationPanel;
