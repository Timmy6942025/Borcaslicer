#!/usr/bin/env node
// Borcaslicer single-file launcher.
//
// Serves index.html with the cross-origin isolation headers the OrcaSlicer GUI's
// pthreads need (SharedArrayBuffer requires COOP + COEP), then opens Chrome.
//
//   node serve.mjs [--port=8787] [--no-open] [--file=index.html]
//
// Any other static host works too, as long as it sends on the HTML response:
//   Cross-Origin-Opener-Policy: same-origin
//   Cross-Origin-Embedder-Policy: require-corp
//   Cross-Origin-Resource-Policy: same-origin
//   X-Content-Type-Options: nosniff
// Opening index.html via file:// will NOT work: file:// is not cross-origin isolated.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let port = 8787;
let open = true;
let file = path.join(here, "index.html");
for (const a of args) {
  if (a.startsWith("--port=")) port = Number(a.slice("--port=".length));
  else if (a === "--no-open") open = false;
  else if (a.startsWith("--file=")) file = path.resolve(a.slice("--file=".length));
  else if (a === "--help" || a === "-h") {
    console.log("usage: node serve.mjs [--port=8787] [--no-open] [--file=index.html]");
    process.exit(0);
  }
}
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error("invalid --port");
  process.exit(2);
}
if (!fs.existsSync(file)) {
  console.error("missing " + file + " (build it with: node tools/embed.mjs)");
  process.exit(1);
}

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Allow": "GET, HEAD" });
    res.end();
    return;
  }
  if (url.pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    const stat = fs.statSync(file);
    res.writeHead(200, { ...headers, "Content-Length": stat.size });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).pipe(res);
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("not found: this launcher serves the single-file index.html only\n");
});

server.on("error", (err) => {
  console.error("server error: " + err.message);
  process.exit(1);
});

server.listen(port, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${port}/`;
  console.log(`Borcaslicer: serving ${file} (${(fs.statSync(file).size / 1048576).toFixed(1)} MB)`);
  console.log(`  ${url}`);
  console.log("  headers: Cross-Origin-Opener-Policy: same-origin, Cross-Origin-Embedder-Policy: require-corp");
  console.log("  (any static host must send those two headers; file:// cannot run the pthread pool)");
  if (open) {
    const candidates = process.platform === "darwin"
      ? [["open", ["-a", "Google Chrome", url]]]
      : process.platform === "win32"
        ? [["cmd", ["/c", "start", "", "chrome", url]]]
        : [["google-chrome", [url]], ["chromium", [url]], ["chromium-browser", [url]], ["xdg-open", [url]]];
    const tryOpen = (i) => {
      if (i >= candidates.length) return;
      const [cmd, cmdArgs] = candidates[i];
      const child = spawn(cmd, cmdArgs, { stdio: "ignore", detached: true });
      child.on("error", () => tryOpen(i + 1));
      child.unref();
    };
    tryOpen(0);
  }
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 200).unref(); });
}
