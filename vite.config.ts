import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    headers: { "Cache-Control": "no-store" },
    proxy: {
      "/web": {
        target: process.env.SCHOLAR_API_TARGET || "http://127.0.0.1:3000",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (outgoing, incoming) => {
            outgoing.setHeader(
              "x-scholar-tenant-host",
              incoming.headers.host || "",
            );
          });
        },
      },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
  preview: { port: 5273, strictPort: true },
});
