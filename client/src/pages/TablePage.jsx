import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, assetUrl } from "../api";
import { calculate } from "../printBill";
const STATUS_TEXT = {
  new: "Order sent. Waiting for the cafe to accept it...",
  accepted: "Accepted! Your order is being prepared and will come to your table.",
  served: "Served. Enjoy your meal!",
  rejected: "Sorry, the cafe could not accept this order. Please ask the staff.",
};

export default function TablePage() {
  const { slug, n } = useParams();
  const table = parseInt(n, 10);
  const storageKey = `fastnfc-order:${slug}:${table}`;
   const [food, setFood] = useState(""); // "" means all
   const [search, setSearch] = useState("");
   const [open, setOpen] = useState({}); // which categories are open
  const [b, setB] = useState(null);
  const [missing, setMissing] = useState(false);
  const [cart, setCart] = useState({}); // dish id -> quantity
  const [order, setOrder] = useState(null); // the order placed from this table
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiter, setWaiter] = useState("idle"); // "idle", "sending" or "waiting"
  const [waiterError, setWaiterError] = useState("");

  // load the business, and any order this phone already placed from this table
  useEffect(() => {
    api
      .getPublic(slug)
      .then((data) => {
        setB(data);
        document.title = `${data.name} - Table ${table}`;
      })
          .catch((err) => setMissing(err.message === "Business not found" ? "notfound" : "offline"));
    try {
      const id = localStorage.getItem(storageKey);
      if (id)
        api
          .getOrder(slug, id)
          .then((o) => {
                       const old = Date.now() - new Date(o.createdAt) >3 * 60 * 60 * 1000; // 3 hours
            if (old || o.status === "served" || o.status === "rejected") localStorage.removeItem(storageKey);
            else setOrder(o);
          })
                    .catch((err) => {
            // delete only if the server says this order does not exist
            if (err.message === "Order not found") localStorage.removeItem(storageKey);
          });
    } catch {}
  }, [slug, table]);

  // while an order is open, ask the server for its status every 4 seconds
  const orderId = order?._id;
  const status = order?.status;
  useEffect(() => {
    if (!orderId || status === "served" || status === "rejected") return;
    const timer = setInterval(() => {
      api.getOrder(slug, orderId).then(setOrder).catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [orderId, status, slug]);

  // if this table already called (page was refreshed), show that
  useEffect(() => {
    api
      .getCall(slug, table)
      .then((c) => setWaiter(c.waiting ? "waiting" : "idle"))
      .catch(() => {});
  }, [slug, table]);

  // while waiting, check if the staff pressed "Done"
  useEffect(() => {
    if (waiter !== "waiting") return;
    const timer = setInterval(() => {
      api
        .getCall(slug, table)
        .then((c) => {
          if (!c.waiting) setWaiter("idle");
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [waiter, slug, table]);

  async function callWaiter() {
    setWaiterError("");
    setWaiter("sending");
    try {
      await api.callWaiter(slug, table);
      setWaiter("waiting");
    } catch (err) {
      setWaiterError(err.message);
      setWaiter("idle");
    }
  }

  const change = (id, delta) =>
    setCart((c) => {
      const qty = Math.max(0, Math.min(20, (c[id] || 0) + delta));
      const next = { ...c };
      if (qty === 0) delete next[id];
      else next[id] = qty;
      return next;
    });

  async function placeOrder() {
    setError("");
    setBusy(true);
    try {
      const items = Object.entries(cart).map(([id, qty]) => ({ id, qty }));
            const res = await api.placeOrder(slug, { table, items });
      // the order is saved on the server now, so remember its id first
      try {
        localStorage.setItem(storageKey, res.id);
      } catch {}
      // if reading it back fails, show the order from the cart
           const full = await api.getOrder(slug, res.id ).catch(() => ({
        _id: res.id,
        status: res.status,
        total: res.total,
        items: items.map((i) => ({ ...b.menu.find((d) => d._id === i.id), qty: i.qty })),
      }));
      setOrder(full);
      setCart({});
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (missing === "offline")
    return (
      <div className="center">
        <p>Could not connect. Please check your internet.</p>
        <button className="btn" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  if (missing) return <p className="center">We could not find this place.</p>;
  if (!b) return <p className="center">Loading...</p>;
  if (!b.tableOrdering || !(table >= 1 && table <= b.tableCount))
    return <p className="center">Ordering is not available at this table.</p>;

  // square, highlighted button for calling the waiter
  const waiterButton = (
    <button
      onClick={callWaiter}
      disabled={waiter !== "idle"}
      style={{
        marginLeft: "auto", // pushes it to the right side
        flexShrink: 0,
        width: 88,
        height: 88,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        padding: 6,
        font: "inherit",
        fontSize: ".8rem",
        fontWeight: 700,
        lineHeight: 1.2,
        color: "#111",
        background: waiter === "waiting" ? "#d8f3dc" : "#ffe500",
        border: "2px solid #111",
        borderRadius: 12,
        cursor: waiter === "idle" ? "pointer" : "default",
      }}
    >
      <span style={{ fontSize: "1.6rem" }}>{waiter === "waiting" ? "✅" : "🔔"}</span>
      {waiter === "waiting" ? "Waiter coming" : waiter === "sending" ? "Calling..." : "Call waiter"}
    </button>
  );

  // after ordering: show the order and how it is going
  if (order) {
    const finished = order.status === "served" || order.status === "rejected";
    return (
      <main className="shop table-page">
        <div className="shop-body order-view">
          <div style={{ display: "flex", alignItems: "center", gap: ".8rem" }}>
            <h1>Table {table}</h1>
            {waiterButton}
          </div>
          {waiterError && <p className="error">{waiterError}</p>}
          <p className={`status status-${order.status}`}>{STATUS_TEXT[order.status]}</p>
          <ul className="list">
            {order.items.map((i, k) => (
              <li key={k}>
                <span>{i.qty} x {i.name}</span>
                <span>₹{i.price * i.qty}</span>
              </li>
            ))}
                          {calculate(b.billSettings || {}, order).sums.map(([label, value]) => (
              <li key={label}>
                <span>{label}</span>
                <span>₹{value}</span>
              </li>
            ))}
            <li className="total">
              <span>Total</span>
              <span>₹{calculate(b.billSettings || {}, order).total}</span>
            </li>
          </ul>
                    <button className="btn" onClick={() => setOrder(null)}>
            {finished ? "Order something else" : "Order more"}
          </button>
          <footer>Powered by fastNFC</footer>
        </div>
      </main>
    );
  }
 const dishes = (b.menu || []).filter((d) => d.available !== false);
const q = search.trim().toLowerCase();
const shown = dishes.filter(
  (d) =>
   (!food || d.foodType === food) &&
    (d.name.toLowerCase().includes(q) || (d.category || "").toLowerCase().includes(q))
);
    // two levels: section -> category -> dishes
  const tree = shown.reduce((acc, d) => {
    const sec = (d.section || "").trim();
    const cat = (d.category || "").trim() || "Menu";
    acc[sec] = acc[sec] || {};
    (acc[sec][cat] = acc[sec][cat] || []).push(d);
    return acc;
  }, {});
  const count = Object.values(cart).reduce((sum, q) => sum + q, 0);
   const picked = dishes.map((d) => ({ price: d.price, qty: cart[d._id] || 0 }));
  const { total } = calculate(b.billSettings || {}, { items: picked });

  return (
    <main className="shop table-page">
     <div className="shop-body">
  <div className="top">
    {b.logoUrl && <img className="top-logo" src={assetUrl(b.logoUrl)} alt={`${b.name} logo`} />}
    <div>
      <h1>{b.name}</h1>
      <span className="muted">Table {table}</span>
    </div>
    {waiterButton}
  </div>
        {waiterError && <p className="error">{waiterError}</p>}
        {dishes.length === 0 && <p className="muted">The menu is not ready yet.</p>}
        <input
  className="search"
  type="search"
  placeholder="Search dishes"
  value={search}
  onChange={(e) => setSearch(e.target.value)}
/>
{dishes.length > 0 && shown.length === 0 && <p className="muted">No dishes found.</p>}
       <div className="food-row">
  {[["", "All"], ["veg", "Veg"], ["egg", "Egg"], ["nonveg", "Non-veg"]].map(([value, text]) => (
    <button key={text} className={food === value ? "on" : ""} aria-pressed={food === value} onClick={() => setFood(value)}>
      {value && <span className={`mark ${value}`} />}
      {text}
    </button>
  ))}
</div>
       <div className="tabs">
  {Object.keys(tree).filter(Boolean).map((name) => (
    <button key={name} onClick={() => document.getElementById(name)?.scrollIntoView({ behavior: "smooth" })}>
      {name}
    </button>
  ))}
</div>{Object.entries(tree).map(([section, cats]) => (
  <div key={section || "_none"} id={section || undefined}>
    {section && <h2 className="menu-section">{section}</h2>}
    {Object.entries(cats).map(([category, list]) => {
      const key = `${section}|${category}`;
      const isOpen = q !== "" || open[key]; // searching opens everything
      const picked = list.reduce((sum, d) => sum + (cart[d._id] || 0), 0);
      return (
        <section key={category}>
          <button
            className="cat-btn"
            aria-expanded={Boolean(isOpen)}
            onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}
          >
            <span>{category} ({list.length})</span>
            <span>{picked > 0 ? `${picked} added ` : ""}{isOpen ? "▲" : "▼"}</span>
          </button>
          {isOpen && (
            <ul className="menu">
              {list.map((d) => (
                <li key={d._id}>
                  <div>
                    <strong>
                      {d.foodType && <span className={`mark ${d.foodType}`} role="img" aria-label={d.foodType} />}
                      {d.name}
                    </strong>
                    <span className="muted">₹{d.price}</span>
                    {d.description && <span className="muted small">{d.description}</span>}
                  </div>
                  <div className="qty">
                    {cart[d._id] ? (
                      <>
                        <button onClick={() => change(d._id, -1)} aria-label={`Remove one ${d.name}`}>-</button>
                        <span>{cart[d._id]}</span>
                      </>
                    ) : null}
                    <button onClick={() => change(d._id, 1)} aria-label={`Add one ${d.name}`}>+</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      );
    })}
  </div>
))}
        {b.menuNote && (
  <p className="muted small" style={{ whiteSpace: "pre-line" }}>{b.menuNote}</p>
)}
        <footer>Powered by fastNFC</footer>
      </div>

      {count > 0 && (
        <div className="cartbar">
          {error && <p className="error">{error}</p>}
          <button className="btn" onClick={placeOrder} disabled={busy}>
            {busy ? "Sending..." : `Place order · ${count} item${count > 1 ? "s" : ""} · ₹${total}`}
          </button>
        </div>
      )}
    </main>
  );
}