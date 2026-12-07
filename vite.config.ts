import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function attachLocalApiMiddleware(
  middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void },
  loadModule: (id: string) => Promise<Record<string, any>>
) {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

  middlewares.use(async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];
    if (!urlPath.startsWith('/api/media') && urlPath !== '/api/health') {
      next();
      return;
    }

    let modulePath: string | null = null;
    if (urlPath === '/api/health') {
      modulePath = './api/health.ts';
    } else if (urlPath === '/api/media/session') {
      modulePath = './api/media/session.ts';
    } else if (urlPath.startsWith('/api/media/')) {
      modulePath = './api/media/[id].ts';
    }

    if (!modulePath) {
      next();
      return;
    }

    try {
      const mod = await loadModule(modulePath);
      await mod.default(req, res);
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: (err as Error).message || 'Local media handler error.' }));
    }
  });
}

function localMediaApiPlugin(): Plugin {
  return {
    name: 'r-ornate-local-media-api',
    configureServer(server) {
      attachLocalApiMiddleware(server.middlewares, (id) => server.ssrLoadModule(id));
    },
    configurePreviewServer(server) {
      attachLocalApiMiddleware(server.middlewares, async (id) => {
        const { tsImport } = await import('tsx/esm/api');
        return tsImport(path.resolve(process.cwd(), id), import.meta.url);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localMediaApiPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router')) {
            return 'vendor-react';
          }
          if (id.includes('/@supabase/')) {
            return 'vendor-supabase';
          }
          if (id.includes('/motion/') || id.includes('/framer-motion/')) {
            return 'vendor-motion';
          }
          if (id.includes('/@tiptap/') || id.includes('/prosemirror-')) {
            return 'vendor-tiptap';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
