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
    if (
      !urlPath.startsWith('/api/media') &&
      !urlPath.startsWith('/api/admin/members') &&
      !urlPath.startsWith('/api/account/delete') &&
      urlPath !== '/api/account/avatar' &&
      urlPath !== '/api/account/password-changed' &&
      urlPath !== '/api/health'
    ) {
      next();
      return;
    }

    let modulePath: string | null = null;
    if (urlPath === '/api/health') {
      modulePath = './api/health.ts';
    } else if (urlPath === '/api/account/avatar') {
      modulePath = './api/account/avatar.ts';
    } else if (urlPath === '/api/account/password-changed') {
      modulePath = './api/account/password-changed.ts';
    } else if (urlPath === '/api/admin/members/delete') {
      modulePath = './api/admin/members/delete.ts';
    } else if (urlPath.startsWith('/api/admin/members')) {
      modulePath = './api/admin/members.ts';
    } else if (urlPath === '/api/account/delete/start') {
      modulePath = './api/account/delete/start.ts';
    } else if (urlPath === '/api/account/delete/advance') {
      modulePath = './api/account/delete/advance.ts';
    } else if (urlPath === '/api/account/delete/status') {
      modulePath = './api/account/delete/status.ts';
    } else if (urlPath === '/api/media/session') {
      modulePath = './api/media/session.ts';
    } else if (urlPath === '/api/media/init-upload') {
      modulePath = './api/media/init-upload.ts';
    } else if (urlPath === '/api/media/complete') {
      modulePath = './api/media/complete.ts';
    } else if (urlPath === '/api/media/upload') {
      modulePath = './api/media/upload.ts';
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
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-motion': ['motion'],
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
