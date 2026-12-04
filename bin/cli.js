#!/usr/bin/env node
// Serves the portrait on a free local port and opens the default browser. No dependencies.
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const root = path.join(__dirname, "..");
const files = { "/": "index.html", "/index.html": "index.html", "/app.js": "app.js", "/secret.js": "secret.js",
  "/assets/portrait.png": "assets/portrait.png", "/assets/depth.png": "assets/depth.png" };
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png" };

const server = http.createServer((req, res) => {
  const rel = files[(req.url || "/").split("?")[0]];
  if (!rel) { res.writeHead(404); return res.end("not found"); }
  fs.readFile(path.join(root, rel), (err, data) => {
    if (err) { res.writeHead(500); return res.end("error"); }
    res.writeHead(200, { "Content-Type": types[path.extname(rel)], "Cache-Control": "no-cache" });
    res.end(data);
  });
});

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
    : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try { const p = spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true }); p.on("error", () => {}); p.unref(); } catch {}
}

let port = Number(process.env.PORT) || 5173;
server.on("error", (e) => {
  if (e.code === "EADDRINUSE" && port < 5273) { port++; server.listen(port, "127.0.0.1"); }
  else { console.error(e.message); process.exit(1); }
});
server.on("listening", () => {
  const url = `http://127.0.0.1:${port}/`;
  console.log(`\n  Living ASCII Portrait is running at ${url}`);
  console.log("  Move your mouse over her, click for a splash. Press F for fps, R to replay.");
  console.log("  Press Ctrl+C to stop.\n");
  openBrowser(url);
});
server.listen(port, "127.0.0.1");
