'use strict';
/* MENUVERSE local server: static SPA + API (shared handler with Vercel) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { handle } = require('./lib/handler');
const ROOT = __dirname;
const PORT = process.env.PORT || 8793;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, pathname) {
  let rel;
  if (pathname === '/' || pathname === '/index.html' || !path.extname(pathname)) rel = 'index.html';
  else if (pathname.startsWith('/assets/')) rel = pathname.slice(1);
  else if (pathname === '/favicon.ico') rel = 'assets/favicon.svg';
  else return false;
  const full = path.join(ROOT, rel);
  if (!full.startsWith(ROOT)) return false;
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600' });
    res.end(data);
  });
  return true;
}
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://x').pathname;
  if (pathname.startsWith('/api/')) { handle(req, res); return; }
  if (pathname.startsWith('/lib/') || pathname.startsWith('/data/') || pathname === '/server.js') { res.writeHead(404); res.end(); return; }
  if (!serveStatic(req, res, pathname)) { res.writeHead(404); res.end(); }
});
server.listen(PORT, () => console.log('MENUVERSE local: http://localhost:' + PORT + '  (demo: burger@menuverse.demo / demo1234)'));
