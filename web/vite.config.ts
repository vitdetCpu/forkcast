import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: Vite on :5173 proxies the game server on :4000. Prod: `npm run build` → web/dist, served by server/.
const target = process.env.FORKCAST_SERVER || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': target,
      '/preview': target,
      '/socket.io': { target, ws: true },
    },
  },
});
