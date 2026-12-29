// Serves the built app. Stello starts this with --port and --zip.
//
// Set STELLO_WEATHER_NO_SHOW=1 to not open a browser.

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { parseArgs } from "node:util";

const DIST = path.join(import.meta.dirname, "dist");

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

export function parseOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      port: { type: "string", default: "8090" },
      zip: { type: "string", default: "80302" },
    },
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`--port must be a number from 0 to 65535, got "${values.port}".`);
  }
  if (!/^\d{5}$/.test(values.zip)) {
    throw new Error(`--zip must be a 5-digit US ZIP code, got "${values.zip}".`);
  }
  return { port, zip: values.zip };
}

export function createApp({ zip, dist = DIST }) {
  return createServer(async (req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-cache" });
      res.end(body);
    };
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      // The page is static, so this is how it learns the --zip it was started with.
      if (pathname === "/config.json") {
        return send(200, TYPES[".json"], JSON.stringify({ zip }));
      }
      const relative = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
      const file = path.resolve(dist, relative);
      if (!file.startsWith(dist + path.sep)) return send(404, "text/plain", "Not found");
      const body = await readFile(file);
      send(200, TYPES[path.extname(file)] ?? "application/octet-stream", body);
    } catch {
      send(404, "text/plain", "Not found");
    }
  });
}

function openBrowser(url) {
  const command = process.platform === "darwin" ? "open" : "xdg-open";
  const child = spawn(command, [url], { stdio: "ignore", detached: true });
  child.on("error", () => {}); // no browser to open; the URL is already printed
  child.unref();
}

function main() {
  let options;
  try {
    options = parseOptions(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }

  const server = createApp(options);
  server.on("error", (error) => {
    console.error(
      error.code === "EADDRINUSE"
        ? `Port ${options.port} is already in use. Choose another with --set port=<number>.`
        : `Could not start: ${error.message}`,
    );
    process.exit(1);
  });
  server.listen(options.port, "127.0.0.1", () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    console.log(`Stello Weather is running at ${url} (Ctrl+C to stop)`);
    if (!process.env.STELLO_WEATHER_NO_SHOW) openBrowser(url);
  });
}

if (import.meta.main) main();
