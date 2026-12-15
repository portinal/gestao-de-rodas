import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import configHandler from './api/config.js';
import identifyHandler from './api/identify.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 10000;
const publicFiles = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/gestao.html', 'gestao.html'],
  ['/admin.js', 'admin.js'],
  ['/catalog.js', 'catalog.js'],
  ['/site.js', 'site.js']
]);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function responseAdapter(response) {
  return {
    statusCode: 200,
    setHeader(name, value) { response.setHeader(name, value); },
    status(code) { this.statusCode = code; return this; },
    json(body) {
      response.writeHead(this.statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(body));
      return this;
    }
  };
}

async function parseJsonBody(request, response, maxBytes = 5_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) {
      response.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: 'A solicitação ficou grande demais.' }));
      return null;
    }
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    response.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: 'Envie dados JSON válidos.' }));
    return null;
  }
}

async function serveStatic(pathname, response) {
  const filename = publicFiles.get(pathname);
  if (!filename) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Página não encontrada.');
    return;
  }
  try {
    const absolutePath = path.join(root, filename);
    const body = await readFile(absolutePath);
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(filename)] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    response.end(body);
  } catch {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Não foi possível carregar a página.');
  }
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url || '/', 'http://localhost').pathname;
  if (pathname === '/api/config') {
    await configHandler(request, responseAdapter(response));
    return;
  }
  if (pathname === '/api/identify') {
    if (request.method === 'POST') {
      request.body = await parseJsonBody(request, response);
      if (request.body === null) return;
    }
    await identifyHandler(request, responseAdapter(response));
    return;
  }
  await serveStatic(pathname, response);
});

server.listen(port, '0.0.0.0', () => {
  console.log(`RodaCerta listening on port ${port}`);
});
