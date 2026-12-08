import { useEffect, useState } from "react";
import splashImage from "@/assets/splash-screen.png";

interface SplashScreenProps {
  onComplete: () => void;
}

const SplashScreen = ({ onComplete }: SplashScreenProps) => {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const fade = window.setTimeout(() => setIsVisible(false), 450);
    const finish = window.setTimeout(onComplete, 950);
    return () => { window.clearTimeout(fade); window.clearTimeout(finish); };
  }, [onComplete]);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-background transition-opacity duration-500 ${
        isVisible ? "opacity-100" : "opacity-0"
      }`}
    >
      <img
        src={splashImage}
        alt="MUET Ride"
        className="w-48 h-48 object-contain mb-6"
      />
      <h1 className="text-3xl font-bold text-primary mb-2">MUET Ride</h1>
      <p className="text-muted-foreground">Your campus ride companion</p>
      <p className="absolute bottom-6 left-0 right-0 text-center text-sm text-muted-foreground font-medium">
        Made with ❤️ by Mubeen Akhund (24-SWE)
      </p>
    </div>
  );
};

export default SplashScreen;
