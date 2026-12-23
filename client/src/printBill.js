import { api } from "./api";

const safe = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");

export async function printBill(o) {
  const shop = await api.getMine();
  const rows = o.items
    .map((i) => `<tr><td>${i.qty} x ${safe(i.name)}</td><td class="r">₹${i.price * i.qty}</td></tr>`)
    .join("");

  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  frame.srcdoc = `<style>
      @page { margin: 0; }
      body { width: 48mm; margin: 0 auto; font: 12px monospace; color: #000; }
      h3, p { text-align: center; margin: 4px 0; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 2px 0; vertical-align: top; }
      .r { text-align: right; white-space: nowrap; }
      .total td { border-top: 1px dashed #000; font-weight: bold; }
    </style>
    <h3>${safe(shop.name)}</h3>
    <p>Table ${o.table}<br>${new Date(o.createdAt).toLocaleString("en-IN")}</p>
    <table>${rows}<tr class="total"><td>Total</td><td class="r">₹${o.total}</td></tr></table>
    <p>Thank you!</p>`;
  frame.onload = () => {
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.appendChild(frame);
}