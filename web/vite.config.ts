import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The API of "npm run api:dev".
  server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:8787" } },
});
