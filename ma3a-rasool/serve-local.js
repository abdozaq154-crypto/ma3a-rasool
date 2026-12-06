"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const root = path.resolve(__dirname);
const realRoot = fs.realpathSync(root);
const port = Number(process.env.PORT) || 4177;
const ALLOWED_HOST_RE = /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/i;
const WINDOWS_RESERVED_RE = /^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\..*)?$/i;
const BLOCKED_EXACT_NAMES = new Set(["serve-local.js", "readme.md", "hisn.json"]);
const BLOCKED_EXTENSIONS = new Set([".cmd", ".bat", ".ps1", ".sh", ".md"]);

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function isAllowedHost(hostHeader) {
  if (!hostHeader) return true;
  return ALLOWED_HOST_RE.test(String(hostHeader).trim());
}

function isBlockedRelativePath(relPath) {
  if (!relPath || relPath === ".") return false;
  const parts = relPath.split(/[\\/]+/).filter(Boolean);
  for (const part of parts) {
    if (part.startsWith(".")) return true;
    if (WINDOWS_RESERVED_RE.test(part)) return true;
    if (/[\x00-\x1f\x7f]/.test(part)) return true;
  }
  const baseName = parts[parts.length - 1].toLowerCase();
  if (BLOCKED_EXACT_NAMES.has(baseName)) return true;
  if (BLOCKED_EXTENSIONS.has(path.extname(baseName))) return true;
  return false;
}

function pipeFileStream(filePath, options, response) {
  const stream = fs.createReadStream(filePath, options);
  stream.on("error", () => {
    if (!response.headersSent) {
      response.writeHead(500).end("File read error");
    } else {
      response.destroy();
    }
  });
  response.on("close", () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(response);
}

const server = http.createServer((request, response) => {
  if (!isAllowedHost(request.headers.host)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end("Method not allowed");
    return;
  }

  if (/[\x00-\x1f\x7f]/.test(request.url || "")) {
    response.writeHead(400).end("Bad request");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }

  if (/[\x00-\x1f\x7f\\]/.test(pathname)) {
    response.writeHead(400).end("Bad request");
    return;
  }

  let filePath = path.resolve(realRoot, `.${pathname}`);
  if (filePath !== realRoot && !filePath.startsWith(`${realRoot}${path.sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  if (filePath === realRoot) filePath = path.join(realRoot, "index.html");

  const relFromRoot = path.relative(realRoot, filePath);
  if (isBlockedRelativePath(relFromRoot)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  fs.realpath(filePath, (rpErr, realPath) => {
    if (rpErr) {
      response.writeHead(rpErr.code === "ENOENT" ? 404 : 500).end("File unavailable");
      return;
    }
    if (!realPath.startsWith(`${realRoot}${path.sep}`)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    fs.stat(realPath, (error, stats) => {
      if (error) {
        response.writeHead(error.code === "ENOENT" ? 404 : 500).end("File unavailable");
        return;
      }
      if (!stats.isFile()) {
        response.writeHead(403).end("Forbidden");
        return;
      }
      const headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "frame-ancestors 'none'",
        "Content-Type": mimeTypes[path.extname(realPath).toLowerCase()] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
      };
      if (request.method === "HEAD") {
        response.writeHead(200, { ...headers, "Content-Length": stats.size }).end();
        return;
      }

      const rangeHeader = request.headers.range;
      if (!rangeHeader) {
        response.writeHead(200, { ...headers, "Content-Length": stats.size });
        pipeFileStream(realPath, undefined, response);
        return;
      }

      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (!match || (!match[1] && !match[2])) {
        response.writeHead(416, { ...headers, "Content-Range": `bytes */${stats.size}` }).end();
        return;
      }
      const suffixLength = match[1] ? 0 : Number(match[2]);
      const start = match[1] ? Number(match[1]) : Math.max(0, stats.size - suffixLength);
      const end = match[2] && match[1] ? Math.min(stats.size - 1, Number(match[2])) : stats.size - 1;
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start >= stats.size ||
        end < start ||
        (suffixLength === 0 && !match[1] && match[2] === "0")
      ) {
        response.writeHead(416, { ...headers, "Content-Range": `bytes */${stats.size}` }).end();
        return;
      }

      response.writeHead(206, {
        ...headers,
        "Content-Length": end - start + 1,
        "Content-Range": `bytes ${start}-${end}/${stats.size}`,
      });
      pipeFileStream(realPath, { start, end }, response);
    });
  });
});

if (require.main === module) {
  server.listen(port, "127.0.0.1", () => {
    console.log(`مع الرسول ﷺ جاهز على http://127.0.0.1:${port}/`);
    console.log(`مجلد التطبيق: ${realRoot}`);
  });
}

module.exports = { server, isAllowedHost, isBlockedRelativePath };
