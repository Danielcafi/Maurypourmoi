const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { readFile } = require('node:fs/promises');
const { extname, join } = require('node:path');
const { createResponseHandler, reply, sendJson, setSecurityHeaders } = require('./response-api');

const ROOT = __dirname;
const PUBLIC_FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/styles.css', 'styles.css'],
  ['/script.js', 'script.js'],
  ['/music.js', 'music.js'],
  ['/assets/favicon.svg', 'assets/favicon.svg'],
  ['/assets/favicon-180.png', 'assets/favicon-180.png'],
  ['/assets/og-image.svg', 'assets/og-image.svg'],
  ['/assets/og-image.png', 'assets/og-image.png'],
]);
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function loadLocalEnvironment() {
  let contents;
  try {
    contents = readFileSync(join(ROOT, '.env'), 'utf8');
  } catch {
    return;
  }

  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || line.trimStart().startsWith('#') || process.env[match[1]] !== undefined) {
      continue;
    }

    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

loadLocalEnvironment();

const handleResponse = createResponseHandler();

async function serveStatic(request, response, pathname) {
  const fileName = PUBLIC_FILES.get(pathname);
  if (!fileName) {
    reply(request, response, 404, { ok: false, error: 'not_found' });
    return;
  }

  try {
    const file = await readFile(join(ROOT, fileName));
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[extname(fileName)],
      'Content-Length': file.length,
    });
    if (request.method === 'HEAD') {
      response.end();
    } else {
      response.end(file);
    }
  } catch {
    reply(request, response, 500, { ok: false, error: 'server_error' });
  }
}

const server = createServer(async (request, response) => {
  setSecurityHeaders(response);

  let pathname;
  try {
    pathname = new URL(request.url, 'http://localhost').pathname;
  } catch {
    sendJson(response, 400, { ok: false, error: 'invalid_request' });
    return;
  }

  if (pathname === '/api/response') {
    await handleResponse(request, response);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    reply(request, response, 405, { ok: false, error: 'method_not_allowed' });
    return;
  }

  await serveStatic(request, response, pathname);
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;

const configuredPort = Number(process.env.PORT);
const port = Number.isInteger(configuredPort) && configuredPort >= 1 && configuredPort <= 65535
  ? configuredPort
  : 3000;

server.listen(port, '0.0.0.0', () => {
  console.log(`Maury site prêt sur le port ${port}.`);
});
