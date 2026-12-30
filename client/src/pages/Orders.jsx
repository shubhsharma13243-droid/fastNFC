import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, setToken } from "../api";
import { printBill, connectPrinter, getMethod, saveMethod, METHODS } from "../printBill";
import EditBill from "./EditBill";
import DayReport from "./DayReport";

// two short tones, made in the browser (no sound file needed)
function playBeep(ctx) {
  if (!ctx) return;
  [880, 1175].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t = ctx.currentTime + i * 0.25;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.start(t);
    osc.stop(t + 0.25);
  });
}

// a bell for waiter calls, so it sounds different from a new order
function playRing(ctx) {
  if (!ctx) return;
  for (let i = 0; i < 6; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = i % 2 ? 1600 : 2000;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t = ctx.currentTime + i * 0.12;
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.start(t);
    osc.stop(t + 0.12);
  }
}

const ago = (iso) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : `${m} min ago`;
};

async function handlePrint(o) {
  try {
    await printBill(o);
    if (getMethod() === "station") alert("Bill sent to the print station.");
  } catch (err) {
    if (err.name !== "AbortError") alert("Could not print. " + err.message);
  }
}

function OrderCard({ o, actions, onEdit }) {
  return (
    <article className={`order-card ${o.status}`}>
      <header>
        <strong>Table {o.table}</strong>
        <span className="muted small">{ago(o.createdAt)}</span>
      </header>
      <ul>
        {o.items.map((i, k) => (
          <li key={k}>{i.qty} x {i.name}</li>
        ))}
      </ul>
      <footer>
        <strong>₹{o.total - (o.discount || 0)}</strong>
      <div className="row">
  {o.status !== "rejected" && (
    <button className="btn ghost" onClick={() => handlePrint(o)}>
      Print bill
    </button>
  )}
  {o.status !== "rejected" && (
    <button className="btn ghost" onClick={() => onEdit(o)}>Edit bill</button>
  )}
  {actions}
</div>
      </footer>
    </article>
  );
}

export default function Orders() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [calls, setCalls] = useState([]); // tables asking for a waiter
  const [error, setError] = useState("");
  const [soundOn, setSoundOn] = useState(false);
  const audioRef = useRef(null);
  const [method, setMethod] = useState(getMethod());
  const [station, setStation] = useState(localStorage.getItem("printStation") === "yes");
  const [printMsg, setPrintMsg] = useState("");
  const printingRef = useRef(false);
  const [editing, setEditing] = useState(null); // the order being edited
  const [showPrinter, setShowPrinter] = useState(false);
  const [showDone, setShowDone] = useState(false);

  function changeMethod(id) {
    saveMethod(id);
    setMethod(id);
    setPrintMsg("");
    if (id === "station" || id === "share") toggleStation(false);
  }

  function toggleStation(on) {
    localStorage.setItem("printStation", on ? "yes" : "no");
    setStation(on);
  }

  async function connect() {
    try {
      await connectPrinter(method);
      setPrintMsg("Printer connected.");
    } catch (err) {
      setPrintMsg(err.message);
    }
  }

  // ask the server for orders now, and again every 5 seconds
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .getOrders()
        .then((data) => {
          if (!alive) return;
          setOrders(data);
          setError("");
        })
        .catch((e) => {
          if (!alive) return;
          if (e.message === "Please log in again") {
            setToken(null);
            navigate("/login");
          } else setError("Cannot reach the server. Trying again...");
        });
    load();
    const timer = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  // ask for waiter calls every 3 seconds
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .getCalls()
        .then((data) => alive && setCalls(data))
        .catch(() => {});
    load();
    const timer = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  // keep ringing while a table is waiting
  const callCount = calls.length;
  useEffect(() => {
    if (!callCount || !soundOn) return;
    playRing(audioRef.current);
    const timer = setInterval(() => playRing(audioRef.current), 4000);
    return () => clearInterval(timer);
  }, [callCount, soundOn]);

  async function finishCall(id) {
    try {
      await api.finishCall(id);
      setCalls((prev) => prev.filter((c) => c._id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  // the print station prints the bills that other devices asked for
  useEffect(() => {
    if (!station || printingRef.current) return;
    const waiting = orders.filter((o) => o.printRequested);
    if (!waiting.length) return;

    printingRef.current = true;
    (async () => {
      for (const o of waiting) {
        try {
          const { claimed } = await api.claimPrint(o._id);
          if (claimed) await printBill(o);
        } catch (err) {
          setPrintMsg("Could not print. " + err.message);
          await api.requestPrint(o._id).catch(() => {}); // try again later
        }
      }
      printingRef.current = false;
    })();
  }, [orders, station]);

  const fresh = orders.filter((o) => o.status === "new").reverse(); // oldest first
  const cooking = orders.filter((o) => o.status === "accepted").reverse();
  const done = orders.filter((o) => o.status === "served" || o.status === "rejected");
  const newCount = fresh.length;

  // while orders wait for an answer: show a count in the tab title and repeat the beep
  useEffect(() => {
    document.title = callCount ? "🔔 Waiter call!" : newCount ? `(${newCount}) New order!` : "Orders";
    if (!newCount || !soundOn) return;
    playBeep(audioRef.current);
    const timer = setInterval(() => playBeep(audioRef.current), 8000);
    return () => clearInterval(timer);
  }, [newCount, soundOn, callCount]);

  async function enableSound() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioRef.current = audioRef.current || new Ctx();
    await audioRef.current.resume();
    setSoundOn(true);
    try {
      await navigator.wakeLock?.request("screen"); // asks the screen to stay on
    } catch {}
  }

  async function setStatus(id, status) {
    if (status === "rejected" && !window.confirm("Reject this order?")) return;
    try {
      const updated = await api.setOrderStatus(id, status);
      setOrders((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="dash orders-page">
      <style>{`
        .orders-page .order-card header strong { font-size: 1.7rem; }
        .orders-page .order-card li { font-size: 1.1rem; }
        .orders-page .order-card .btn { font-size: 1.05rem; padding: .8rem 1.1rem; }
      `}</style>
      <header className="dash-top">
        <strong className="brand">Orders</strong>
        <div className="row">
          {soundOn ? (
            <span className="muted small">Sound alerts are on</span>
          ) : (
            <button className="btn" onClick={enableSound}>Turn on sound alerts</button>
          )}
          <button className="btn ghost" onClick={() => setShowPrinter(!showPrinter)}>⚙ Printer</button>
          <Link className="btn ghost" to="/dashboard">Back to dashboard</Link>
        </div>
      </header>

      {!soundOn && <p className="muted small">Press "Turn on sound alerts" once, so you hear every new order.</p>}
      {error && <p className="error">{error}</p>}

      {showPrinter && (
        <div className="row small">
          <label>
            Print using{" "}
            <select value={method} onChange={(e) => changeMethod(e.target.value)}>
              {METHODS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </label>
          {(method === "bluetooth" || method === "serial") && (
            <button className="btn ghost" onClick={connect}>Connect printer</button>
          )}
          {method !== "station" && method !== "share" && (
            <label>
              <input type="checkbox" checked={station} onChange={(e) => toggleStation(e.target.checked)} />{" "}
              This device is the print station
            </label>
          )}
        </div>
      )}
      {printMsg && <p className="muted small">{printMsg}</p>}

      {editing && (
        <EditBill
          key={editing._id}
          order={editing}
          onSaved={(u) => setOrders((prev) => prev.map((o) => (o._id === u._id ? u : o)))}
          onClose={() => setEditing(null)}
        />
      )}

      {calls.length > 0 && (
        <section>
          <h2>Waiter calls ({calls.length})</h2>
          {calls.map((c) => (
            <article className="order-card new" key={c._id}>
              <header>
                <strong>🔔 Table {c.table}</strong>
                <span className="muted small">{ago(c.createdAt)}</span>
              </header>
              <button className="btn" onClick={() => finishCall(c._id)}>Done</button>
            </article>
          ))}
        </section>
      )}

      <div className="orders-grid">
        <section>
          <h2>New orders ({fresh.length})</h2>
          {fresh.length === 0 && <p className="muted">No new orders.</p>}
          {fresh.map((o) => (
            <OrderCard
              onEdit={setEditing}
              key={o._id}
              o={o}
              actions={
                <>
                  <button className="btn" onClick={() => setStatus(o._id, "accepted")}>Accept</button>
                  <button className="btn ghost" onClick={() => setStatus(o._id, "rejected")}>Reject</button>
                </>
              }
            />
          ))}
        </section>

        <section>
          <h2>Being prepared ({cooking.length})</h2>
          {cooking.length === 0 && <p className="muted">Nothing in the kitchen.</p>}
          {cooking.map((o) => (
            <OrderCard
              onEdit={setEditing}
              key={o._id}
              o={o}
              actions={<button className="btn" onClick={() => setStatus(o._id, "served")}>Mark served</button>}
            />
          ))}
        </section>
      </div>

      <DayReport />

      <button className="btn ghost" onClick={() => setShowDone(!showDone)}>
        {showDone ? "Hide finished" : `Show finished (${done.length})`}
      </button>
      {showDone && <h2>Finished (last 24 hours)</h2>}
      {showDone && done.length === 0 && <p className="muted">Nothing yet.</p>}
      <div className="orders-grid">
        {showDone && done.map((o) => (
          <OrderCard key={o._id} onEdit={setEditing} o={o} actions={<span className="muted small">{o.status === "served" ? "Served" : "Rejected"}</span>} />
        ))}
      </div>
    </div>
  );
}