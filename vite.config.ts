import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// The app calls the API directly (see src/lib/api.ts and VITE_API_URL); there is no proxy.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "localhost",
    port: 5173,
    strictPort: true,
    headers: { "Cache-Control": "no-store" },
  },
  build: { outDir: "dist", emptyOutDir: true },
  preview: { host: "localhost", port: 5273, strictPort: true },
});
