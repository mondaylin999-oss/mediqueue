import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, Route, Routes, useParams } from "react-router-dom";
import {
  callNext,
  getPatient,
  getQueue,
  issueToken,
  markServed,
  recallToken,
  resetQueue,
  skipToken,
} from "./api";
import type { PatientView, QueueSnapshot, Token } from "./types";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<DeskPage />} />
      <Route path="/board" element={<BoardPage />} />
      <Route path="/patient/:code" element={<PatientPage />} />
    </Routes>
  );
}

function useQueue() {
  const [queue, setQueue] = useState<QueueSnapshot | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    getQueue()
      .then(setQueue)
      .catch((err: Error) => setError(err.message));
    const source = new EventSource("/api/events");
    source.onmessage = (event) => {
      setQueue(JSON.parse(event.data) as QueueSnapshot);
    };
    source.onerror = () => {
      getQueue().then(setQueue).catch(() => undefined);
    };
    return () => source.close();
  }, []);

  return { queue, setQueue, error, setError };
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="page">
      <header className="top">
        <div>
          <p className="eyebrow">CodeDreamer prototype</p>
          <h1>MediQueue</h1>
          <p className="muted">Clinic token and waiting-room tracker</p>
        </div>
        <nav>
          <Link to="/">Reception</Link>
          <Link to="/board">Queue board</Link>
          <Link to="/patient/MQ-1009">Sample patient</Link>
        </nav>
      </header>
      {children}
    </div>
  );
}

function DeskPage() {
  const { queue, setQueue, error, setError } = useQueue();
  const [patientName, setPatientName] = useState("");
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
  const [latest, setLatest] = useState<Token | null>(null);
  const newestToken = latest ?? newestFromQueue(queue);

  async function onIssue(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const result = await issueToken({ patientName, phone, reason });
      setQueue(result.queue);
      const issued = [...result.queue.waiting].sort((a, b) => b.number - a.number)[0];
      setLatest(issued ?? null);
      setPatientName("");
      setPhone("");
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue token");
    }
  }

  async function run(action: () => Promise<{ queue: QueueSnapshot } | QueueSnapshot>) {
    setError("");
    try {
      const result = await action();
      setQueue("queue" in result ? result.queue : result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  }

  return (
    <Shell>
      {error ? <p className="error">{error}</p> : null}
      {!queue ? (
        <p>Loading clinic queue…</p>
      ) : (
        <main className="grid">
          <section className="panel">
            <h2>{queue.clinic.name}</h2>
            <p className="muted">{queue.clinic.township}</p>
            <div className="now">
              <span>Now serving</span>
              <strong>{queue.nowServing ? queue.nowServing.number : "—"}</strong>
              <small>{queue.nowServing?.patientName ?? "No patient in the room"}</small>
            </div>
            <div className="actions">
              <button className="primary" onClick={() => run(callNext)}>
                Call next
              </button>
              {queue.nowServing ? (
                <>
                  <button onClick={() => run(() => markServed(queue.nowServing!.id))}>Mark served</button>
                  <button onClick={() => run(() => skipToken(queue.nowServing!.id))}>Skip current</button>
                </>
              ) : null}
              <button onClick={() => run(resetQueue)}>Reset demo day</button>
            </div>
            <form onSubmit={onIssue} className="form">
              <h3>Issue next token</h3>
              <label>
                Patient name
                <input value={patientName} onChange={(e) => setPatientName(e.target.value)} required />
              </label>
              <label>
                Phone
                <input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
              <label>
                Reason
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="General consultation" />
              </label>
              <button className="primary" type="submit">
                Add patient and issue token
              </button>
            </form>
            {newestToken ? (
              <div className="ticket">
                <p>
                  Latest token <strong>{newestToken.number}</strong> · {newestToken.code}
                </p>
                <p>
                  Patient link: <Link to={`/patient/${newestToken.code}`}>/patient/{newestToken.code}</Link>
                </p>
                <img alt={`QR code for ${newestToken.code}`} src={`/api/patient/${newestToken.code}/qr`} />
              </div>
            ) : (
              <p className="muted">Issue a token to show the patient link and QR code.</p>
            )}
          </section>

          <section className="panel">
            <h2>Waiting</h2>
            <TokenTable
              tokens={queue.waiting}
              empty="No patients waiting."
              actions={(token) => (
                <button onClick={() => run(() => skipToken(token.id))}>Skip</button>
              )}
            />
            <h3>Skipped</h3>
            <TokenTable
              tokens={queue.skipped}
              empty="No skipped tokens."
              actions={(token) => (
                <button onClick={() => run(() => recallToken(token.id))}>Recall</button>
              )}
            />
            <h3>Daily summary</h3>
            <div className="stats">
              <Stat label="Patients served" value={String(queue.stats.patientsServed)} />
              <Stat label="Average wait" value={`${queue.stats.averageWaitMinutes} min`} />
              <Stat label="Average consult" value={`${queue.stats.averageConsultMinutes} min`} />
              <Stat
                label="Peak hour"
                value={queue.stats.peakHour == null ? "—" : `${queue.stats.peakHour}:00`}
              />
            </div>
          </section>
        </main>
      )}
    </Shell>
  );
}

function BoardPage() {
  const { queue, error } = useQueue();
  return (
    <Shell>
      {error ? <p className="error">{error}</p> : null}
      {!queue ? (
        <p>Loading board…</p>
      ) : (
        <main className="board">
          <section className="panel hero">
            <p>Now serving</p>
            <strong>{queue.nowServing ? queue.nowServing.number : "—"}</strong>
            <span>{queue.clinic.name}</span>
          </section>
          <section className="panel">
            <h2>Up next</h2>
            <ol className="upnext">
              {queue.waiting.slice(0, 8).map((token) => (
                <li key={token.id}>
                  <strong>{token.number}</strong>
                  <span>{token.patientName}</span>
                </li>
              ))}
            </ol>
            {queue.waiting.length === 0 ? <p>The waiting list is empty.</p> : null}
          </section>
        </main>
      )}
    </Shell>
  );
}

function PatientPage() {
  const { code = "" } = useParams();
  const [view, setView] = useState<PatientView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const load = () =>
      getPatient(code)
        .then((data) => {
          if (alive) setView(data);
        })
        .catch((err: Error) => {
          if (alive) setError(err.message);
        });
    load();
    const timer = window.setInterval(load, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [code]);

  return (
    <Shell>
      {error ? <p className="error">{error}</p> : null}
      {!view ? (
        <p>Looking up token…</p>
      ) : (
        <main className="panel patient">
          <p className="muted">{view.clinic.name}</p>
          <h2>
            Token {view.token.number}
          </h2>
          <p>
            {view.token.patientName} · {view.token.reason}
          </p>
          <div className="now">
            <span>Now serving</span>
            <strong>{view.nowServing ?? "—"}</strong>
          </div>
          <p className="status">Status: {labelStatus(view.token.status)}</p>
          {view.token.status === "waiting" ? (
            <p>
              {view.peopleAhead} patient{view.peopleAhead === 1 ? "" : "s"} ahead. Estimated wait about{" "}
              <strong>{view.estimatedWaitMinutes} minutes</strong>, based on an average consultation of{" "}
              {view.avgConsultMinutes} minutes.
            </p>
          ) : null}
          {view.token.status === "serving" ? <p>Please come to the consultation room now.</p> : null}
          {view.token.status === "served" ? <p>This visit is complete.</p> : null}
          {view.token.status === "skipped" ? (
            <p>This token was skipped. Ask reception to recall it when you return.</p>
          ) : null}
          <img alt={`QR code for ${view.token.code}`} src={`/api/patient/${view.token.code}/qr`} />
        </main>
      )}
    </Shell>
  );
}

function TokenTable({
  tokens,
  empty,
  actions,
}: {
  tokens: Token[];
  empty: string;
  actions: (token: Token) => ReactNode;
}) {
  if (!tokens.length) return <p className="muted">{empty}</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Token</th>
          <th>Patient</th>
          <th>Reason</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {tokens.map((token) => (
          <tr key={token.id}>
            <td>
              {token.number}
              <div>
                <Link to={`/patient/${token.code}`}>{token.code}</Link>
              </div>
            </td>
            <td>{token.patientName}</td>
            <td>{token.reason}</td>
            <td>{actions(token)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function newestFromQueue(queue: QueueSnapshot | null) {
  if (!queue) return null;
  const tokens = [
    ...(queue.nowServing ? [queue.nowServing] : []),
    ...queue.waiting,
    ...queue.skipped,
    ...queue.recentServed,
  ];
  return tokens.sort((a, b) => b.number - a.number)[0] ?? null;
}

function labelStatus(status: Token["status"]) {
  if (status === "waiting") return "Waiting";
  if (status === "serving") return "Now serving";
  if (status === "served") return "Served";
  return "Skipped";
}
