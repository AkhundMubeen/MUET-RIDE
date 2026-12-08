// Initialize PWA install prompt capture BEFORE React mounts
import "./hooks/usePWAInstall";

import { registerSW } from "virtual:pwa-register";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// Ensure the service worker is registered ASAP so install prompt becomes available reliably
registerSW({ immediate: true });
// Remove the older PWA's cross-account API cache on upgrade.
if ("caches" in window) void caches.delete("supabase-cache").catch(() => undefined);

createRoot(document.getElementById("root")!).render(<App />);
