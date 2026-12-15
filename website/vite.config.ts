import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api/": {
        target: loadEnv(mode, ".", "NOWAY_").NOWAY_WORKER_URL || "http://127.0.0.1:8787",
        changeOrigin: true,
      },
    },
  },
}));
