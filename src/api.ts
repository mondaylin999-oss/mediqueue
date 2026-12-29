import type { PatientView, QueueSnapshot } from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data as T;
}

export function getQueue() {
  return request<QueueSnapshot>("/api/queue");
}

export function issueToken(payload: { patientName: string; phone: string; reason: string }) {
  return request<{ queue: QueueSnapshot }>("/api/tokens", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function callNext() {
  return request<{ queue: QueueSnapshot }>("/api/queue/next", { method: "POST" });
}

export function markServed(id: string) {
  return request<{ queue: QueueSnapshot }>(`/api/tokens/${id}/served`, { method: "POST" });
}

export function skipToken(id: string) {
  return request<{ queue: QueueSnapshot }>(`/api/tokens/${id}/skip`, { method: "POST" });
}

export function recallToken(id: string) {
  return request<{ queue: QueueSnapshot }>(`/api/tokens/${id}/recall`, { method: "POST" });
}

export function resetQueue() {
  return request<QueueSnapshot>("/api/reset", { method: "POST" });
}

export function getPatient(code: string) {
  return request<PatientView>(`/api/patient/${encodeURIComponent(code)}`);
}
