import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "web",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/sessions": "http://localhost:4174",
      "/agents": "http://localhost:4174"
    }
  },
  build: {
    outDir: "../dist/web",
    emptyOutDir: true
  }
});
