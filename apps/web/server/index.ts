import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";
import { handleIdentificationRequest } from "./identification.ts";
import { PersistentRequestLedger } from "./quotaLedger.ts";

const port = Number(process.env.PORT ?? "8787");
const host = process.env.HOST ?? "127.0.0.1";
const apiKey = process.env.PLANTNET_API_KEY;
const publicOrigin = process.env.PUBLIC_ORIGIN;
const isProduction = process.env.NODE_ENV === "production";
const configuredOrigins = process.env.ALLOWED_ORIGINS;
const allowedOrigins = new Set(
  (configuredOrigins ??
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8787")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
);

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be a valid TCP port.");
}
if (isProduction && (!publicOrigin || !configuredOrigins || allowedOrigins.size === 0)) {
  throw new Error("PUBLIC_ORIGIN and ALLOWED_ORIGINS must be configured in production.");
}
if (publicOrigin) {
  allowedOrigins.add(publicOrigin);
}

const webRoot = resolve(
  process.env.WEB_DIST_DIR ?? join(fileURLToPath(new URL(".", import.meta.url)), "../dist")
);
const usageFile =
  process.env.PLANTNET_USAGE_FILE ??
  join(
    process.env.HOME ?? process.cwd(),
    ".local",
    "share",
    "plant-identification-pwa",
    "usage.json"
  );
const requestLedger = new PersistentRequestLedger(usageFile);

const server = createServer(async (incoming, outgoing) => {
  try {
    await routeRequest(incoming, outgoing);
  } catch {
    if (!outgoing.headersSent) {
      sendJson(outgoing, 500, {
        error: { code: "server_error", message: "The server could not complete this request." }
      });
    } else {
      outgoing.destroy();
    }
  }
});

server.listen(port, host, () => {
  console.info(`Plant identification server listening on ${host}:${port}`);
});

async function routeRequest(
  incoming: IncomingMessage,
  outgoing: ServerResponse
): Promise<void> {
  const requestUrl = new URL(incoming.url ?? "/", `http://${incoming.headers.host ?? "localhost"}`);

  if (requestUrl.pathname.startsWith("/api/")) {
    await routeApi(incoming, outgoing, requestUrl);
    return;
  }

  if (incoming.method !== "GET" && incoming.method !== "HEAD") {
    sendJson(outgoing, 405, {
      error: { code: "invalid_request", message: "This method is not supported." }
    });
    return;
  }

  await serveWebAsset(requestUrl.pathname, outgoing, incoming.method === "HEAD");
}

async function routeApi(
  incoming: IncomingMessage,
  outgoing: ServerResponse,
  requestUrl: URL
): Promise<void> {
  if (requestUrl.pathname === "/api/health" && incoming.method === "GET") {
    sendJson(outgoing, 200, { status: "ok", identificationConfigured: Boolean(apiKey) });
    return;
  }

  const origin = incoming.headers.origin;
  if (!origin || !allowedOrigins.has(origin)) {
    sendJson(outgoing, 403, {
      error: { code: "origin_not_allowed", message: "This request origin is not allowed." }
    });
    return;
  }

  outgoing.setHeader("access-control-allow-origin", origin);
  outgoing.setHeader("vary", "Origin");
  outgoing.setHeader("cache-control", "no-store");

  if (incoming.method === "OPTIONS") {
    outgoing.writeHead(204, {
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "600"
    });
    outgoing.end();
    return;
  }

  if (requestUrl.pathname !== "/api/identify") {
    sendJson(outgoing, 404, {
      error: { code: "not_found", message: "This API route does not exist." }
    });
    return;
  }

  const body = await readBoundedBody(incoming);
  if (!body) {
    sendJson(outgoing, 413, {
      error: {
        code: "payload_too_large",
        message: "The selected images exceed the 8 MB request limit."
      }
    });
    return;
  }

  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (typeof value === "string") {
      headers.set(name, value);
    }
  }
  const request = new Request(`http://localhost${requestUrl.pathname}${requestUrl.search}`, {
    method: incoming.method,
    headers,
    body: new Uint8Array(body)
  });
  const response = await handleIdentificationRequest(request, {
    apiKey,
    consumeRequest: () => requestLedger.consume()
  });
  outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  outgoing.end(await response.text());
}

async function readBoundedBody(incoming: IncomingMessage): Promise<Buffer | null> {
  const maxMultipartBytes =
    IDENTIFICATION_LIMITS.maxTotalBytes +
    IDENTIFICATION_LIMITS.maxMultipartOverheadBytes;
  const declaredLength = Number(incoming.headers["content-length"] ?? "0");
  if (declaredLength > maxMultipartBytes) {
    incoming.resume();
    return null;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxMultipartBytes) {
      incoming.resume();
      return null;
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, size);
}

async function serveWebAsset(
  pathname: string,
  outgoing: ServerResponse,
  headOnly: boolean
): Promise<void> {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(outgoing, 400, {
      error: { code: "invalid_request", message: "The requested path is invalid." }
    });
    return;
  }
  const targetPath = resolve(webRoot, `.${decodedPath}`);
  if (targetPath !== webRoot && !targetPath.startsWith(`${webRoot}${sep}`)) {
    sendJson(outgoing, 404, {
      error: { code: "not_found", message: "The requested file does not exist." }
    });
    return;
  }

  let filePath = targetPath;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) {
      filePath = join(webRoot, "index.html");
    }
  } catch {
    filePath = join(webRoot, "index.html");
  }

  try {
    const fileInfo = await stat(filePath);
    outgoing.writeHead(200, {
      "content-type": contentTypeFor(filePath),
      "content-length": fileInfo.size,
      "cache-control": filePath.endsWith("index.html")
        ? "no-cache"
        : "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    });
    if (headOnly) {
      outgoing.end();
      return;
    }
    createReadStream(filePath).pipe(outgoing);
  } catch {
    const index = await readFile(join(webRoot, "index.html"));
    outgoing.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-length": index.length,
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    });
    outgoing.end(headOnly ? undefined : index);
  }
}

function contentTypeFor(filePath: string): string {
  const extension = extname(filePath);
  switch (extension) {
    case ".css":
      return "text/css; charset=utf-8";
    case ".html":
      return "text/html; charset=utf-8";
    case ".ico":
      return "image/x-icon";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".json":
    case ".webmanifest":
      return "application/json; charset=utf-8";
    case ".png":
      return "image/png";
    case ".svg":
      return "image/svg+xml";
    case ".woff2":
      return "font/woff2";
    default:
      return "application/octet-stream";
  }
}

function sendJson(
  outgoing: ServerResponse,
  status: number,
  payload: Record<string, unknown>
): void {
  const body = JSON.stringify(payload);
  outgoing.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  outgoing.end(body);
}
