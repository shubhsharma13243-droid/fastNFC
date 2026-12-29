import { useEffect, useState } from "react";
import { api } from "../api";

export default function EditBill({ order, onSaved, onClose }) {
  // a copy of the order, so typing does not change anything until Save
  const [items, setItems] = useState(order.items.map((i) => ({ ...i })));
  const [discount, setDiscount] = useState(order.discount || "");
  const [menu, setMenu] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getMine().then((shop) => setMenu(shop.menu || [])).catch(() => {});
  }, []);

  const change = (n, values) => setItems(items.map((i, k) => (k === n ? { ...i, ...values } : i)));

  // if the typed name is a dish on the menu, fill its price
  function changeName(n, name) {
    const dish = menu.find((m) => m.name === name);
    change(n, dish ? { name, price: dish.price } : { name });
  }

  const total = items.reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);

  async function save() {
    setBusy(true);
    try {
      onSaved(await api.editOrder(order._id, { items, discount }));
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="panel" style={{ marginBottom: "1.2rem" }}>
      <h2>Edit bill: Table {order.table}</h2>
      <datalist id="menu-names">
        {menu.map((m) => <option key={m._id} value={m.name} />)}
      </datalist>

      {items.map((i, n) => (
        <div className="row" key={n}>
          <input list="menu-names" value={i.name} placeholder="Item, e.g. Extra cheese"
            onChange={(e) => changeName(n, e.target.value)} />
          <input className="price" type="number" min="0" value={i.price} placeholder="Price"
            onChange={(e) => change(n, { price: e.target.value })} />
          <input className="price" type="number" min="1" value={i.qty} placeholder="Qty"
            onChange={(e) => change(n, { qty: e.target.value })} />
          <button className="btn ghost" onClick={() => setItems(items.filter((_, k) => k !== n))}>Remove</button>
        </div>
      ))}
      <button className="btn ghost" onClick={() => setItems([...items, { name: "", price: "", qty: 1 }])}>
        Add item
      </button>

      <label>Discount (₹)
        <input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
      </label>
      <p>Items total: ₹{total} (GST and charges are added on the printed bill)</p>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="btn" onClick={save} disabled={busy}>Save bill</button>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </section>
  );
}