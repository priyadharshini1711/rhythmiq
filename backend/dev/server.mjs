/**
 * Local API for development: serves the real Apps Script code over HTTP against an emulated sheet stored in
 * .dev-data/. It is not used in production. Options: PORT, DEV_LATENCY_MS, DEV_ACCESS_KEY.
 */
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createBackend } from './fake-gas.mjs';

const port = +(process.env.PORT || 8787);
const latency = +(process.env.DEV_LATENCY_MS || 150);
const accessKey = process.env.DEV_ACCESS_KEY || 'dev-key';
const backend = createBackend({ statePath: join(process.cwd(), '.dev-data', 'sheets.json'), accessKey });
// Re-running setup on a version change upgrades the local sheet the same way it upgrades Google's.
if (!backend.isSetUp() || backend.state().properties.SCHEMA_VERSION !== backend.ctx.APP_VERSION) backend.setup();

createServer((req, res) => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  if (req.method === 'GET') { res.writeHead(200, headers); res.end(backend.ctx.doGet().getContent()); return; }
  if (req.method !== 'POST') { res.writeHead(405, headers); res.end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => setTimeout(() => {
    res.writeHead(200, headers);
    res.end(JSON.stringify(backend.post(body)));
  }, latency));
}).listen(port, '127.0.0.1', () => {
  console.log(`Rhythmiq local API on http://127.0.0.1:${port} (data in .dev-data/, access key: see DEV_ACCESS_KEY or docs/TESTING.md)`);
});
