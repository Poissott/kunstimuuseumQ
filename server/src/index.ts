import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { admin } from './admin';
import { api } from './api';
import { config } from './config';
import { migrate } from './db';

const app = new Hono();

app.use('*', secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'self'"], styleSrc: ["'unsafe-inline'"], scriptSrc: ["'unsafe-inline'"], imgSrc: ["'self'", 'data:'] } }));
app.use('*', bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'body_too_large' }, 413) }));
// The native app doesn't need CORS; allow it only in development for the Expo web build.
if (!config.isProduction) app.use('/api/*', cors());

app.route('/api', api);
app.route('/admin', admin);
app.get('/', (c) => c.redirect('/admin'));

app.onError((err, c) => {
  // Middleware rejections (e.g. CSRF origin check → 403) keep their own status.
  if (err instanceof HTTPException) return err.getResponse();
  console.error(err);
  return c.json({ error: 'server_error' }, 500);
});

await migrate();
serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, (info) => {
  console.log(`Museum quiz server on http://localhost:${info.port} (admin: /admin)`);
});
