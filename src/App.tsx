import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useParams } from "react-router-dom";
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

function Shell({ children, variant }: { children: ReactNode; variant?: "board" | "patient" }) {
  return (
    <div className={`page${variant ? ` page-${variant}` : ""}`}>
      <header className="top">
        <div className="brand">
          <div className="mark" aria-hidden="true">
            MQ
          </div>
          <div>
            <p className="eyebrow">CodeDreamer prototype</p>
            <h1>MediQueue</h1>
            <p className="muted">Clinic token and waiting-room tracker</p>
          </div>
        </div>
        <nav>
          <NavLink to="/" end>
            Reception
          </NavLink>
          <NavLink to="/board">Queue board</NavLink>
          <NavLink to="/patient/MQ-1009">Sample patient</NavLink>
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
        <p className="loading">Loading clinic queue…</p>
      ) : (
        <main className="grid">
          <section className="panel desk-panel">
            <div className="clinic-head">
              <div>
                <p className="kicker">Today’s clinic</p>
                <h2>{queue.clinic.name}</h2>
                <p className="muted">{queue.clinic.township}</p>
              </div>
              <span className="live-pill">Live desk</span>
            </div>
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
                  <button className="warn" onClick={() => run(() => skipToken(queue.nowServing!.id))}>
                    Skip current
                  </button>
                </>
              ) : null}
              <button className="ghost" onClick={() => run(resetQueue)}>
                Reset demo day
              </button>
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
                <div className="ticket-copy">
                  <p className="kicker">Latest token</p>
                  <p>
                    <strong className="ticket-number">{newestToken.number}</strong>
                    <span className="token-code">{newestToken.code}</span>
                  </p>
                  <p>
                    Patient link: <Link to={`/patient/${newestToken.code}`}>/patient/{newestToken.code}</Link>
                  </p>
                </div>
                <img alt={`QR code for ${newestToken.code}`} src={`/api/patient/${newestToken.code}/qr`} />
              </div>
            ) : (
              <p className="muted">Issue a token to show the patient link and QR code.</p>
            )}
          </section>

          <section className="panel queue-panel">
            <div className="section-head">
              <h2>Waiting</h2>
              <span className="count-pill">{queue.waiting.length} in line</span>
            </div>
            <TokenTable
              tokens={queue.waiting}
              empty="No patients waiting."
              actions={(token) => (
                <button className="warn" onClick={() => run(() => skipToken(token.id))}>
                  Skip
                </button>
              )}
            />
            <div className="section-head">
              <h3>Skipped</h3>
              <span className="count-pill muted-pill">{queue.skipped.length}</span>
            </div>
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
    <Shell variant="board">
      {error ? <p className="error">{error}</p> : null}
      {!queue ? (
        <p className="loading">Loading board…</p>
      ) : (
        <main className="board">
          <section className="panel hero">
            <p className="kicker">Now serving</p>
            <strong>{queue.nowServing ? queue.nowServing.number : "—"}</strong>
            <span>{queue.nowServing?.patientName ?? "Please wait"}</span>
            <em>{queue.clinic.name}</em>
          </section>
          <section className="panel">
            <div className="section-head">
              <h2>Up next</h2>
              <span className="count-pill">{queue.waiting.length} waiting</span>
            </div>
            <ol className="upnext">
              {queue.waiting.slice(0, 8).map((token, index) => (
                <li key={token.id} className={index === 0 ? "next-up" : undefined}>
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
    <Shell variant="patient">
      {error ? <p className="error">{error}</p> : null}
      {!view ? (
        <p className="loading">Looking up token…</p>
      ) : (
        <main className="panel patient">
          <p className="muted">{view.clinic.name}</p>
          <div className="patient-token">
            <div>
              <p className="kicker">Your token</p>
              <h2>
                Token {view.token.number}
              </h2>
            </div>
            <span className={`status-pill status-${view.token.status}`}>{labelStatus(view.token.status)}</span>
          </div>
          <p className="patient-meta">
            {view.token.patientName} · {view.token.reason}
          </p>
          <div className="now">
            <span>Now serving</span>
            <strong>{view.nowServing ?? "—"}</strong>
          </div>
          <p className="status">Status: {labelStatus(view.token.status)}</p>
          {view.token.status === "waiting" ? (
            <p className="wait-copy">
              {view.peopleAhead} patient{view.peopleAhead === 1 ? "" : "s"} ahead. Estimated wait about{" "}
              <strong>{view.estimatedWaitMinutes} minutes</strong>, based on an average consultation of{" "}
              {view.avgConsultMinutes} minutes.
            </p>
          ) : null}
          {view.token.status === "serving" ? <p className="wait-copy">Please come to the consultation room now.</p> : null}
          {view.token.status === "served" ? <p className="wait-copy">This visit is complete.</p> : null}
          {view.token.status === "skipped" ? (
            <p className="wait-copy">This token was skipped. Ask reception to recall it when you return.</p>
          ) : null}
          <div className="qr-wrap">
            <img alt={`QR code for ${view.token.code}`} src={`/api/patient/${view.token.code}/qr`} />
            <p className="muted">{view.token.code}</p>
          </div>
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
  if (!tokens.length) return <p className="muted empty-note">{empty}</p>;
  return (
    <ul className="token-list">
      {tokens.map((token) => (
        <li key={token.id}>
          <div className="token-id">
            <strong>{token.number}</strong>
            <Link to={`/patient/${token.code}`}>{token.code}</Link>
          </div>
          <div className="token-person">
            <span>{token.patientName}</span>
            <small>{token.reason}</small>
          </div>
          <div className="token-action">{actions(token)}</div>
        </li>
      ))}
    </ul>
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
