import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    host: "::",
    port: 8080,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@radix-ui")) return "radix-vendor";
          if (id.includes("@tanstack")) return "query-vendor";
          if (id.includes("@neon")) return "neon-auth";
          if (id.includes("lucide-react") || id.includes("@phosphor-icons")) return "icons-vendor";
          if (id.includes("react-dom") || id.includes("react-router-dom") || /[/\\]react[/\\]/.test(id)) {
            return "react-vendor";
          }
        },
      },
    },
  },
});
