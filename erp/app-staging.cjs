'use strict';

const base = require('./base-path.cjs');
if (!process.env.ORIGIN) throw new Error('Nastavi ORIGIN na izvor testne aplikacije.');
process.env.FUELME_ADMIN_AUTH_FILE ||= require('node:path').join(__dirname, '.fuelme-admin.json');
const { createServer } = require('node:http');

import('./build-erp/handler.js').then(({ handler }) => {
  const app = createServer((req, res) => {
    const target = req.url ?? '/';
    if (!target.startsWith('/') || target.startsWith('//')) {
      res.writeHead(400).end();
      return;
    }
    const pathname = target.split('?')[0];
    // Passenger can pass either the original URL or a path relative to the mount.
    if (pathname !== base && !pathname.startsWith(base + '/')) req.url = base + target;
    handler(req, res);
  });
  app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1');
}).catch(() => {
  console.error('FuelMe ERP se ni zagnal.');
  process.exitCode = 1;
});
