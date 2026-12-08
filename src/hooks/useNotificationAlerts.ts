import { useCallback } from "react";

type AlertType = "bid" | "accept" | "complete" | "cancel" | "arrived";

const ALERT_PATTERNS: Record<AlertType, { vibration: number[]; frequency: number; duration: number }> = {
  bid: { vibration: [100, 50, 100], frequency: 600, duration: 150 },
  accept: { vibration: [200, 100, 200, 100, 200], frequency: 800, duration: 200 },
  complete: { vibration: [300, 100, 300], frequency: 500, duration: 250 },
  cancel: { vibration: [400, 200, 400], frequency: 300, duration: 300 },
  arrived: { vibration: [100, 50, 100, 50, 100, 50, 100], frequency: 700, duration: 180 },
};

const playTone = (frequency: number, duration: number) => {
  try {
    const audioContext = new (window.AudioContext || (window as Window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.frequency.value = frequency;
    oscillator.type = "sine";

    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration / 1000);

    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + duration / 1000);

    // Cleanup
    setTimeout(() => {
      audioContext.close();
    }, duration + 100);
  } catch (error) {
    console.log("Audio not supported:", error);
  }
};

const vibrate = (pattern: number[]) => {
  try {
    if ("vibrate" in navigator) {
      navigator.vibrate(pattern);
    }
  } catch (error) {
    console.log("Vibration not supported:", error);
  }
};

export function useNotificationAlerts() {
  const triggerAlert = useCallback((type: AlertType) => {
    const pattern = ALERT_PATTERNS[type];
    if (pattern) {
      playTone(pattern.frequency, pattern.duration);
      vibrate(pattern.vibration);
    }
  }, []);

  return { triggerAlert };
}
