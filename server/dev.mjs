import { serve } from '@hono/node-server'

import app from './index.mjs'

// $PORT (injected by the deploy platform) wins when set; 3000 stays the sandbox default (= VIBE_BACKEND_PORT).
const port = Number(process.env.PORT) || 3000

// @hono/node-server passes { incoming, outgoing } as the Hono env, while the Worker runtime passes its bindings;
// hand Hono process.env here so getEnv(c) (c.env ?? process.env) resolves the same variables in both.
serve({ fetch: (req) => app.fetch(req, process.env), port, hostname: '0.0.0.0' }, (info) => {
  console.log('app-studio-app backend listening on ' + info.port)
})
