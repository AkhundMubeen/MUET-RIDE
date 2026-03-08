import { useEffect, useState } from "react";

interface BidCountdownProps {
  createdAt: string;
  expirySeconds?: number;
}

const BidCountdown = ({ createdAt, expirySeconds = 60 }: BidCountdownProps) => {
  const [remaining, setRemaining] = useState<number>(0);

  useEffect(() => {
    const calculate = () => {
      const created = new Date(createdAt).getTime();
      const now = Date.now();
      const elapsed = Math.floor((now - created) / 1000);
      const left = Math.max(0, expirySeconds - elapsed);
      setRemaining(left);
    };

    calculate();
    const interval = setInterval(calculate, 1000);
    return () => clearInterval(interval);
  }, [createdAt, expirySeconds]);

  const isUrgent = remaining <= 15;
  const isWarning = remaining <= 30 && remaining > 15;

  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-semibold ${
        isUrgent
          ? "bg-destructive/20 text-destructive animate-pulse"
          : isWarning
          ? "bg-yellow-500/20 text-yellow-600"
          : "bg-muted text-muted-foreground"
      }`}
    >
      <span className="text-sm">⏱</span>
      <span>{remaining}s</span>
    </div>
  );
};

export default BidCountdown;
