const TEXT_FIELDS = [
  ["tagline", "Tagline (under shop name)"],
  ["address", "Address"],
  ["gstNumber", "GST number"],
  ["fssaiNumber", "FSSAI number"],
  ["upiId", "UPI ID (for Scan to pay)"],
];

export default function BillSettings({ value = {}, onChange }) {
  const set = (key, v) => onChange({ ...value, [key]: v });
  const setRow = (list, i, key, v) =>
    set(list, value[list].map((row, n) => (n === i ? { ...row, [key]: v } : row)));
  const addRow = (list, row) => set(list, [...(value[list] || []), row]);
  const removeRow = (list, i) => set(list, value[list].filter((_, n) => n !== i));

  return (
    <section className="panel">
      <h2>Bill settings</h2>
      {TEXT_FIELDS.map(([key, label]) => (
        <label key={key}>{label}
          <input value={value[key] || ""} onChange={(e) => set(key, e.target.value)} />
        </label>
      ))}
      <label>GST %
        <input type="number" min="0" max="50" value={value.gstPercent ?? ""}
          onChange={(e) => set("gstPercent", e.target.value)} />
      </label>

      <p>Other details (licence number etc.)</p>
      {(value.extraLines || []).map((x, i) => (
        <div className="row" key={i}>
          <input value={x.label || ""} placeholder="Name, e.g. Licence No"
            onChange={(e) => setRow("extraLines", i, "label", e.target.value)} />
          <input value={x.value || ""} placeholder="Number"
            onChange={(e) => setRow("extraLines", i, "value", e.target.value)} />
          <button className="btn ghost" onClick={() => removeRow("extraLines", i)}>Remove</button>
        </div>
      ))}
      <button className="btn ghost" onClick={() => addRow("extraLines", { label: "", value: "" })}>Add detail</button>

      <p>Extra charges</p>
      {(value.charges || []).map((c, i) => (
        <div className="row" key={i}>
          <input value={c.name || ""} placeholder="e.g. Service charge"
            onChange={(e) => setRow("charges", i, "name", e.target.value)} />
          <select value={c.kind || "percent"} onChange={(e) => setRow("charges", i, "kind", e.target.value)}>
            <option value="percent">%</option>
            <option value="amount">₹</option>
          </select>
          <input className="price" type="number" min="0" value={c.value ?? ""}
            onChange={(e) => setRow("charges", i, "value", e.target.value)} />
          <button className="btn ghost" onClick={() => removeRow("charges", i)}>Remove</button>
        </div>
      ))}
      <button className="btn ghost" onClick={() => addRow("charges", { name: "", kind: "percent", value: "" })}>Add charge</button>

      <label>Bottom message (offers, thank you)
        <textarea rows={5} value={value.footer || ""} onChange={(e) => set("footer", e.target.value)} />
      </label>
    </section>
  );
}