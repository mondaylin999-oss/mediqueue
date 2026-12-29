import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, "..", "data");
const storePath = path.join(dataDir, "store.json");
const seedPath = path.join(dataDir, "seed.json");

function minutesAgo(minutes) {
  if (minutes == null) return null;
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export function materializeSeed(seed = JSON.parse(fs.readFileSync(seedPath, "utf8"))) {
  return {
    clinic: seed.clinic,
    nextNumber: seed.nextNumber,
    tokens: seed.tokens.map((token) => ({
      id: token.id,
      number: token.number,
      code: token.code,
      patientName: token.patientName,
      phone: token.phone,
      reason: token.reason,
      status: token.status,
      issuedAt: minutesAgo(token.issuedMinutesAgo),
      calledAt: minutesAgo(token.calledMinutesAgo),
      closedAt: minutesAgo(token.closedMinutesAgo),
    })),
  };
}

export function loadStore() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(storePath)) {
    const store = materializeSeed();
    fs.writeFileSync(storePath, JSON.stringify(store, null, 2));
  }
  return JSON.parse(fs.readFileSync(storePath, "utf8"));
}

export function saveStore(store) {
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = `${storePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, storePath);
}

export function resetStore() {
  const store = materializeSeed();
  saveStore(store);
  return store;
}

export function publicToken(token) {
  return {
    id: token.id,
    number: token.number,
    code: token.code,
    patientName: token.patientName,
    phone: token.phone,
    reason: token.reason,
    status: token.status,
    issuedAt: token.issuedAt,
    calledAt: token.calledAt,
    closedAt: token.closedAt,
  };
}

export function snapshot(store) {
  const serving = store.tokens.find((token) => token.status === "serving") ?? null;
  const waiting = store.tokens
    .filter((token) => token.status === "waiting")
    .sort((a, b) => a.number - b.number);
  const skipped = store.tokens
    .filter((token) => token.status === "skipped")
    .sort((a, b) => a.number - b.number);
  const served = store.tokens.filter((token) => token.status === "served");
  const avgConsult = averageConsultMinutes(store);
  return {
    clinic: store.clinic,
    nowServing: serving ? publicToken(serving) : null,
    waiting: waiting.map(publicToken),
    skipped: skipped.map(publicToken),
    recentServed: served
      .slice()
      .sort((a, b) => String(b.closedAt).localeCompare(String(a.closedAt)))
      .slice(0, 8)
      .map(publicToken),
    avgConsultMinutes: avgConsult,
    stats: dailyStats(store, avgConsult),
  };
}

export function patientView(store, code) {
  const token = store.tokens.find((item) => item.code.toLowerCase() === String(code).toLowerCase());
  if (!token) return null;
  const serving = store.tokens.find((item) => item.status === "serving") ?? null;
  const waiting = store.tokens
    .filter((item) => item.status === "waiting")
    .sort((a, b) => a.number - b.number);
  const avgConsult = averageConsultMinutes(store);
  let ahead = 0;
  if (token.status === "waiting") {
    ahead = waiting.filter((item) => item.number < token.number).length + (serving ? 1 : 0);
  } else if (token.status === "serving") {
    ahead = 0;
  }
  const estimatedWaitMinutes =
    token.status === "waiting" ? Math.max(0, Math.round(ahead * avgConsult)) : 0;
  return {
    clinic: store.clinic,
    token: publicToken(token),
    nowServing: serving ? serving.number : null,
    peopleAhead: token.status === "waiting" ? ahead : 0,
    estimatedWaitMinutes,
    avgConsultMinutes: avgConsult,
  };
}

function averageConsultMinutes(store) {
  const durations = store.tokens
    .filter((token) => token.status === "served" && token.calledAt && token.closedAt)
    .map((token) => (Date.parse(token.closedAt) - Date.parse(token.calledAt)) / 60_000)
    .filter((minutes) => minutes > 0 && minutes < 120);
  if (!durations.length) return store.clinic.defaultConsultMinutes;
  const avg = durations.reduce((sum, value) => sum + value, 0) / durations.length;
  return Math.max(1, Math.round(avg * 10) / 10);
}

function dailyStats(store, avgConsult) {
  const served = store.tokens.filter((token) => token.status === "served");
  const waits = served
    .filter((token) => token.issuedAt && token.calledAt)
    .map((token) => (Date.parse(token.calledAt) - Date.parse(token.issuedAt)) / 60_000)
    .filter((minutes) => minutes >= 0);
  const averageWait = waits.length
    ? Math.round((waits.reduce((sum, value) => sum + value, 0) / waits.length) * 10) / 10
    : 0;
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, issued: 0, served: 0 }));
  for (const token of store.tokens) {
    if (token.issuedAt) hours[new Date(token.issuedAt).getHours()].issued += 1;
    if (token.status === "served" && token.closedAt) {
      hours[new Date(token.closedAt).getHours()].served += 1;
    }
  }
  const peak = hours.reduce((best, row) => (row.issued > best.issued ? row : best), hours[0]);
  return {
    patientsServed: served.length,
    waiting: store.tokens.filter((token) => token.status === "waiting").length,
    skipped: store.tokens.filter((token) => token.status === "skipped").length,
    averageWaitMinutes: averageWait,
    averageConsultMinutes: avgConsult,
    peakHour: peak.issued ? peak.hour : null,
    peakIssued: peak.issued,
    hours: hours.filter((row) => row.issued || row.served),
  };
}

export function issueToken(store, { patientName, phone, reason }) {
  const number = store.nextNumber;
  store.nextNumber += 1;
  const token = {
    id: `tok-${Date.now()}`,
    number,
    code: `MQ-${1000 + number}`,
    patientName: patientName.trim(),
    phone: (phone || "").trim(),
    reason: (reason || "General consultation").trim(),
    status: "waiting",
    issuedAt: new Date().toISOString(),
    calledAt: null,
    closedAt: null,
  };
  store.tokens.push(token);
  return token;
}

export function callNext(store) {
  const current = store.tokens.find((token) => token.status === "serving");
  if (current) {
    current.status = "served";
    current.closedAt = new Date().toISOString();
  }
  const next = store.tokens
    .filter((token) => token.status === "waiting")
    .sort((a, b) => a.number - b.number)[0];
  if (!next) return { served: current ?? null, serving: null };
  next.status = "serving";
  next.calledAt = new Date().toISOString();
  return { served: current ?? null, serving: next };
}

export function markServed(store, id) {
  const token = findToken(store, id);
  if (token.status !== "serving") {
    throw new Error("Only the token now being served can be marked served.");
  }
  token.status = "served";
  token.closedAt = new Date().toISOString();
  return token;
}

export function skipToken(store, id) {
  const token = findToken(store, id);
  if (token.status !== "waiting" && token.status !== "serving") {
    throw new Error("Only a waiting or serving token can be skipped.");
  }
  token.status = "skipped";
  token.closedAt = new Date().toISOString();
  return token;
}

export function recallToken(store, id) {
  const token = findToken(store, id);
  if (token.status !== "skipped") {
    throw new Error("Only a skipped token can be recalled.");
  }
  token.status = "waiting";
  token.closedAt = null;
  token.calledAt = null;
  return token;
}

function findToken(store, id) {
  const token = store.tokens.find((item) => item.id === id || item.code === id);
  if (!token) throw new Error("Token not found.");
  return token;
}
