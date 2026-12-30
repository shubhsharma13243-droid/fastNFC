import { useEffect, useState } from "react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { api } from "../api";
import { calculate } from "../printBill";

// today's date as YYYY-MM-DD, in this device's time
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const STATUS = { new: "New", accepted: "Being prepared", served: "Served", rejected: "Rejected" };
const counts = (o) => o.status === "accepted" || o.status === "served";

export default function DayReport() {
  const [date, setDate] = useState(today());
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // a new date means the old total is no longer right
  useEffect(() => {
    setReport(null);
    setError("");
  }, [date]);

  async function load() {
    if (!date) return setError("Pick a date first.");
    setBusy(true);
    setError("");
    try {
      const from = new Date(date + "T00:00:00");
      const to = new Date(from);
      to.setDate(to.getDate() + 1);
      const [shop, orders] = await Promise.all([api.getMine(), api.getDay(from.toISOString(), to.toISOString())]);
      const rows = orders.map((o) => ({ o, amount: calculate(shop.billSettings || {}, o).total }));
      const sold = rows.filter((r) => counts(r.o));
      setReport({ shop, from, rows, count: sold.length, total: sold.reduce((sum, r) => sum + r.amount, 0) });
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  function makePdf() {
    const { shop, from, rows, count, total } = report;
    const day = from.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const pdf = new jsPDF();
    pdf.setFontSize(16);
    pdf.text(shop.name, 14, 16);
    pdf.setFontSize(11);
    pdf.text(day, 14, 24);
    pdf.text(`Orders counted: ${count}    Day total: Rs ${total}`, 14, 31);
    autoTable(pdf, {
      startY: 37,
      head: [["Time", "Table", "Items", "Status", "Amount (Rs)"]],
      body: rows.map(({ o, amount }) => [
        new Date(o.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        o.table,
        o.items.map((i) => `${i.qty} x ${i.name}`).join("\n"),
        STATUS[o.status],
        amount,
      ]),
    });
    pdf.save(`orders-${date}.pdf`);
  }

  return (
    <section>
      <h2>Day total</h2>
      <div className="row">
      <input style={{ width: "auto" }} type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        <button className="btn ghost" onClick={load} disabled={busy}>{busy ? "Loading..." : "Show total"}</button>
        {report && report.rows.length > 0 && <button className="btn" onClick={makePdf}>Download PDF</button>}
      </div>
      {error && <p className="error">{error}</p>}
      {report && (
        <p>
          {report.rows.length === 0 ? "No orders on this day." : <><strong>₹{report.total}</strong> from {report.count} orders</>}
        </p>
      )}
    </section>
  );
}