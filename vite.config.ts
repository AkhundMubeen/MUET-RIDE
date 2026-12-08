import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [],
      manifest: {
        name: "MUET RIDE",
        short_name: "MUET Ride",
        description: "Find affordable rides to/from MUET. Choose Bike, Car, or Rickshaw. Negotiate fares with verified peers.",
        start_url: "/",
        display: "standalone",
        background_color: "#F47525",
        theme_color: "#F47525",
        orientation: "portrait",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any"
          },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any"
          }
        ]
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MB
        globPatterns: ["index.html", "assets/*.{js,css,png}", "icons/icon-512.png"],
        // Never put authenticated API reads or location data in a shared browser cache.
        globIgnores: ["assets/LiveMap-*", "assets/CommunityChat-*"],
        cleanupOutdatedCaches: true,
      }
    })
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
