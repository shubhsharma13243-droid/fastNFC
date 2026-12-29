import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, setToken } from "../api";
import { printBill, connectPrinter, getMethod, saveMethod, METHODS } from "../printBill";
import EditBill from "./EditBill";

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
  const [error, setError] = useState("");
  const [soundOn, setSoundOn] = useState(false);
  const audioRef = useRef(null);
  const [method, setMethod] = useState(getMethod());
  const [station, setStation] = useState(localStorage.getItem("printStation") === "yes");
  const [printMsg, setPrintMsg] = useState("");
  const printingRef = useRef(false);
  const [editing, setEditing] = useState(null); // the order being edited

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
    document.title = newCount ? `(${newCount}) New order!` : "Orders";
    if (!newCount || !soundOn) return;
    playBeep(audioRef.current);
    const timer = setInterval(() => playBeep(audioRef.current), 8000);
    return () => clearInterval(timer);
  }, [newCount, soundOn]);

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
    <div className="dash">
      <header className="dash-top">
        <strong className="brand">Orders</strong>
        <div className="row">
          {soundOn ? (
            <span className="muted small">Sound alerts are on</span>
          ) : (
            <button className="btn" onClick={enableSound}>Turn on sound alerts</button>
          )}
          <Link className="btn ghost" to="/dashboard">Back to dashboard</Link>
        </div>
      </header>

      {!soundOn && <p className="muted small">Press "Turn on sound alerts" once, so you hear every new order.</p>}
      {error && <p className="error">{error}</p>}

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
      {printMsg && <p className="muted small">{printMsg}</p>}

      {editing && (
        <EditBill
          key={editing._id}
          order={editing}
          onSaved={(u) => setOrders((prev) => prev.map((o) => (o._id === u._id ? u : o)))}
          onClose={() => setEditing(null)}
        />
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

      <h2>Finished (last 24 hours)</h2>
      {done.length === 0 && <p className="muted">Nothing yet.</p>}
      <div className="orders-grid">
        {done.map((o) => (
          <OrderCard key={o._id} onEdit={setEditing} o={o} actions={<span className="muted small">{o.status === "served" ? "Served" : "Rejected"}</span>} />
        ))}
      </div>
    </div>
  );
}