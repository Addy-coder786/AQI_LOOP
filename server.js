// Tiny static server for the SiltLoop digital twin. No dependencies.
// Run: node server.js   then open http://localhost:5173
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = Number(process.env.PORT) || 5173;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

const readings = require('./api/readings.js');   // same code Vercel runs; rows stay in memory locally
const dispatch = require('./api/dispatch.js');   // cleaning orders, same idea
const auth = require('./api/auth.js');           // logins and accounts
const boxes = require('./api/boxes.js');         // the list of Dust Boxes (admin page)
const pages = { '/admin': '/admin.html', '/login': '/login.html', '/user': '/live.html' };   // as in vercel.json

http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/api/readings') return readings(req, res);
  if (url === '/api/dispatch') return dispatch(req, res);
  if (url === '/api/auth') return auth(req, res);
  if (url === '/api/boxes') return boxes(req, res);
  url = pages[url] || url;
  if (url.split(/[\\/]/).some(p => p.startsWith('.'))) { res.writeHead(403); return res.end('Forbidden'); }   // .env.local, .git, .vercel
  let file = path.normalize(path.join(root, url === '/' ? 'index.html' : url));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).listen(port, () => console.log(`SiltLoop twin running at http://localhost:${port}`));
