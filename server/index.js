import express from "express";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import {
  callNext,
  issueToken,
  loadStore,
  markServed,
  patientView,
  publicToken,
  recallToken,
  resetStore,
  saveStore,
  skipToken,
  snapshot,
} from "./store.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(root, "..");
const distDir = path.join(projectRoot, "dist");
const port = Number(process.env.PORT || 3002);
const dev = process.argv.includes("--dev");
const clients = new Set();

const app = express();
app.use(express.json({ limit: "1mb" }));

function broadcast() {
  const payload = `data: ${JSON.stringify(snapshot(loadStore()))}\n\n`;
  for (const res of clients) res.write(payload);
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "mediqueue" });
});

app.get("/api/queue", (_req, res) => {
  res.json(snapshot(loadStore()));
});

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify(snapshot(loadStore()))}\n\n`);
  clients.add(res);
  req.on("close", () => clients.delete(res));
});

app.post("/api/tokens", (req, res) => {
  const patientName = String(req.body?.patientName || "").trim();
  if (!patientName) {
    res.status(400).json({ error: "Patient name is required." });
    return;
  }
  const store = loadStore();
  const token = issueToken(store, {
    patientName,
    phone: req.body?.phone,
    reason: req.body?.reason,
  });
  saveStore(store);
  broadcast();
  res.status(201).json({ token: publicToken(token), queue: snapshot(store) });
});

app.post("/api/queue/next", (_req, res) => {
  const store = loadStore();
  const result = callNext(store);
  saveStore(store);
  broadcast();
  res.json({
    served: result.served ? publicToken(result.served) : null,
    serving: result.serving ? publicToken(result.serving) : null,
    queue: snapshot(store),
  });
});

app.post("/api/tokens/:id/served", (req, res) => {
  mutate(req, res, markServed);
});

app.post("/api/tokens/:id/skip", (req, res) => {
  mutate(req, res, skipToken);
});

app.post("/api/tokens/:id/recall", (req, res) => {
  mutate(req, res, recallToken);
});

app.get("/api/patient/:code", (req, res) => {
  const view = patientView(loadStore(), req.params.code);
  if (!view) {
    res.status(404).json({ error: "Token not found." });
    return;
  }
  res.json(view);
});

app.get("/api/patient/:code/qr", async (req, res) => {
  const view = patientView(loadStore(), req.params.code);
  if (!view) {
    res.status(404).json({ error: "Token not found." });
    return;
  }
  const origin = `${req.protocol}://${req.get("host")}`;
  const url = `${origin}/patient/${view.token.code}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 220 });
  res.type("image/svg+xml").send(svg);
});

app.post("/api/reset", (_req, res) => {
  const store = resetStore();
  broadcast();
  res.json(snapshot(store));
});

function mutate(req, res, action) {
  try {
    const store = loadStore();
    const token = action(store, req.params.id);
    saveStore(store);
    broadcast();
    res.json({ token: publicToken(token), queue: snapshot(store) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
}

if (dev) {
  const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5174"], {
    cwd: projectRoot,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  vite.on("exit", (code) => {
    if (code) process.exit(code);
  });
} else {
  if (!fs.existsSync(path.join(distDir, "index.html"))) {
    console.error("Frontend build missing. Run npm run build, then npm start.");
    process.exit(1);
  }
  app.use(express.static(distDir));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
}

app.listen(port, "127.0.0.1", () => {
  loadStore();
  console.log(`MediQueue on http://127.0.0.1:${port}`);
  if (dev) console.log("Open the Vite app at http://127.0.0.1:5174");
});
