// Zero-dependency Vercel Static Server Simulator
// Faithful to vercel.json: "cleanUrls": true, "trailingSlash": false

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.rules': 'text/plain; charset=utf-8',
};

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function sendText(res, status, contentType, body, method = 'GET') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': String(buf.length),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (method === 'HEAD') {
    res.end();
  } else {
    res.end(buf);
  }
}

function sendRedirect(res, status, location, method = 'GET') {
  res.writeHead(status, {
    Location: location,
    'Content-Length': '0',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end();
}

function isRegularFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

export async function startServer({ rootDir, port = 0, host = '127.0.0.1' }) {
  const rootAbs = path.resolve(rootDir);

  const server = http.createServer((req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      sendText(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed', method);
      return;
    }

    const rawUrl = req.url || '/';
    const rawPathOnly = rawUrl.split('?')[0];
    let rawDecoded;
    try {
      rawDecoded = decodeURIComponent(rawPathOnly);
    } catch {
      sendText(res, 400, 'text/plain; charset=utf-8', 'Malformed URL encoding', method);
      return;
    }

    if (rawDecoded.includes('\0') || rawDecoded.includes('\\')) {
      sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden', method);
      return;
    }

    // Check raw path segments for traversal BEFORE WHATWG URL or posix normalization
    if (rawDecoded.split('/').some((seg) => seg === '..')) {
      sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden', method);
      return;
    }

    let parsed;
    try {
      parsed = new URL(rawUrl, `http://${host}`);
    } catch {
      sendText(res, 400, 'text/plain; charset=utf-8', 'Bad Request', method);
      return;
    }

    const decodedPath = decodeURIComponent(parsed.pathname);

    const normalized = path.posix.normalize(decodedPath);
    const relPath = normalized.replace(/^\/+/, '');
    const resolved = path.resolve(rootAbs, relPath);
    if (resolved !== rootAbs && !resolved.startsWith(rootAbs + path.sep)) {
      sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden', method);
      return;
    }

    const search = parsed.search || '';

    // Rule 1: trailingSlash: false (for any non-root path ending with '/')
    if (normalized.length > 1 && normalized.endsWith('/')) {
      const target = normalized.slice(0, -1) || '/';
      sendRedirect(res, 308, `${target}${search}`, method);
      return;
    }

    // Rule 2: cleanUrls: true (.html / /index.html -> clean URL 308 redirects when file exists)
    if (normalized === '/index.html' && isRegularFile(resolved)) {
      sendRedirect(res, 308, `/${search}`, method);
      return;
    }
    if (normalized.endsWith('.html') && isRegularFile(resolved)) {
      const clean = normalized.endsWith('/index.html')
        ? normalized.slice(0, -11) || '/'
        : normalized.slice(0, -5) || '/';
      sendRedirect(res, 308, `${clean}${search}`, method);
      return;
    }

    // Rule 3: Static & Clean URL Resolution
    if (normalized === '/') {
      const indexFile = path.join(rootAbs, 'index.html');
      if (isRegularFile(indexFile)) {
        const data = fs.readFileSync(indexFile);
        sendText(res, 200, 'text/html; charset=utf-8', data, method);
        return;
      }
    } else {
      // Direct file match (e.g., /assets/logo.png, /css/style.css, /robots.txt, /sitemap.xml)
      if (isRegularFile(resolved)) {
        const data = fs.readFileSync(resolved);
        sendText(res, 200, getMimeType(resolved), data, method);
        return;
      }
      // Extensionless clean URL match -> <path>.html or <path>/index.html
      if (path.posix.extname(normalized) === '') {
        const htmlCandidate = path.resolve(rootAbs, `${relPath}.html`);
        if (
          htmlCandidate.startsWith(rootAbs + path.sep) &&
          isRegularFile(htmlCandidate)
        ) {
          const data = fs.readFileSync(htmlCandidate);
          sendText(res, 200, 'text/html; charset=utf-8', data, method);
          return;
        }
        const dirIndexCandidate = path.resolve(rootAbs, relPath, 'index.html');
        if (
          dirIndexCandidate.startsWith(rootAbs + path.sep) &&
          isRegularFile(dirIndexCandidate)
        ) {
          const data = fs.readFileSync(dirIndexCandidate);
          sendText(res, 200, 'text/html; charset=utf-8', data, method);
          return;
        }
      }
    }

    // Rule 4: 404.html Fallback with HTTP 404 status
    const notFoundFile = path.join(rootAbs, '404.html');
    if (isRegularFile(notFoundFile)) {
      const data = fs.readFileSync(notFoundFile);
      sendText(res, 404, 'text/html; charset=utf-8', data, method);
      return;
    }
    sendText(res, 404, 'text/plain; charset=utf-8', 'Not Found', method);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const baseUrl = `http://${host}:${actualPort}`;

  return {
    server,
    host,
    port: actualPort,
    baseUrl,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// CLI execution
async function main() {
  const args = process.argv.slice(2);
  let rootDir = path.resolve(import.meta.dirname, '..');
  let port = 4173;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--root' && args[i + 1]) {
      rootDir = path.resolve(args[++i]);
    } else if (args[i] === '--port' && args[i + 1]) {
      port = Number(args[++i]);
    }
  }
  const srv = await startServer({ rootDir, port });
  console.log(`MSM cleanUrl server listening on ${srv.baseUrl} (root: ${rootDir})`);
  const shutdown = async () => {
    await srv.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
