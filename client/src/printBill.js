import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { api } from "./api";

export const METHODS = [
  { id: "system", label: "Print popup (USB, WiFi, AirPrint)" },
  { id: "bluetooth", label: "Bluetooth BLE (Chrome, or Bluefy on iPad)" },
  { id: "serial", label: "Paired Bluetooth (Chrome on computer or Android)" },
  { id: "rawbt", label: "RawBT app (Android)" },
  { id: "share", label: "Share to another app" },
  { id: "station", label: "Send to the print station" },
];

export const getMethod = () => localStorage.getItem("printMethod") || "system";
export const saveMethod = (id) => localStorage.setItem("printMethod", id);

// Bluetooth services that receipt printers commonly use
const SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
];

let bleDevice = null;
let bleWriter = null;
let serialPort = null;

// must be called from a button tap
export async function connectPrinter(method) {
  if (method === "bluetooth") {
    if (!navigator.bluetooth) throw new Error("This browser has no Bluetooth support");
    bleDevice = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    bleWriter = null;
    await getWriter();
  } else if (method === "serial") {
    if (!navigator.serial) throw new Error("This browser cannot use paired printers");
    serialPort = await navigator.serial.requestPort();
  }
}

async function getWriter() {
  if (!bleDevice) throw new Error("Press Connect printer first");
  if (bleDevice.gatt.connected && bleWriter) return bleWriter;
  const server = await bleDevice.gatt.connect();
  for (const service of await server.getPrimaryServices()) {
    for (const c of await service.getCharacteristics()) {
      if (c.properties.write || c.properties.writeWithoutResponse) return (bleWriter = c);
    }
  }
  throw new Error("This printer did not accept a connection");
}

async function sendBluetooth(data) {
  const writer = await getWriter();
  for (let i = 0; i < data.length; i += 20) {
    const part = data.slice(i, i + 20);
    if (writer.properties.write) await writer.writeValueWithResponse(part);
    else await writer.writeValueWithoutResponse(part);
  }
}

async function sendSerial(data) {
  if (!serialPort) serialPort = (await navigator.serial?.getPorts())?.[0];
  if (!serialPort) throw new Error("Press Connect printer first");
  await serialPort.open({ baudRate: 9600 });
  const writer = serialPort.writable.getWriter();
  try {
    await writer.write(data);
  } finally {
    writer.releaseLock();
    await serialPort.close();
  }
}

const money = (n) => (Math.round(n * 100) / 100).toFixed(2);

// all the bill maths in one place, so every print method shows the same numbers
 
export function calculate(s, o) {
  const round = (n) => Math.round(n * 100) / 100;
  const subtotal = o.items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const charges = (s.charges || []).map((c) => ({
    name: c.name || "Charge",
    amount: round(c.kind === "amount" ? c.value || 0 : (subtotal * (c.value || 0)) / 100),
  }));
  const discount = o.discount || 0;
  const taxable = Math.max(0, subtotal + charges.reduce((sum, c) => sum + c.amount, 0) - discount);
  const gst = s.gstPercent || 0;
  const half = round((taxable * gst) / 200);
  const total = Math.round(taxable + half * 2);

  const sums = [["Sub Total", money(subtotal)], ...charges.map((c) => [c.name, money(c.amount)])];
  if (discount) sums.push(["Discount", "-" + money(discount)]);
  if (gst) sums.push([`CGST ${gst / 2}%`, money(half)], [`SGST ${gst / 2}%`, money(half)]);
  return { sums, total };
}

// the lines above and below the item list
function billParts(shop, o) {
  const s = shop.billSettings || {};
  const head = [
    s.tagline,
    s.address,
    s.gstNumber && `GST No: ${s.gstNumber}`,
    s.fssaiNumber && `FSSAI No: ${s.fssaiNumber}`,
    ...(s.extraLines || []).filter((x) => x.value).map((x) => `${x.label}: ${x.value}`),
    shop.phone && `Phone: ${shop.phone}`,
  ].filter(Boolean);
  const info = [
    `Bill No: ${o._id.slice(-6).toUpperCase()}`,
    `Date: ${new Date(o.createdAt).toLocaleString("en-IN")}`,
    `Bill To: Table ${o.table}`,
  ];
  const count = `Total Items: ${o.items.length}   Qty: ${o.items.reduce((n, i) => n + i.qty, 0)}`;
  return { s, head, info, count, ...calculate(s, o) };
}

// plain text bill, 32 characters wide (58mm paper)
function billText(shop, o) {
  const W = 32;
  // break long text into lines of 32 characters, between words
  const wrap = (text, width = W) => {
    const lines = [""];
    for (const word of String(text).split(" ")) {
      const last = lines[lines.length - 1];
      if (!last) lines[lines.length - 1] = word;
      else if (last.length + word.length < width) lines[lines.length - 1] += " " + word;
      else lines.push(word);
    }
    return lines.flatMap((l) => l.match(new RegExp(`.{1,${width}}`, "g")) || [""]);
  };
  const center = (t) => wrap(t).map((l) => " ".repeat(Math.floor((W - l.length) / 2)) + l);
  const pair = (left, right) => left.padEnd(W - right.length - 1) + " " + right;
  const cols = (name, qty, rate, amount) =>
    name.padEnd(14) + String(qty).padStart(3) + String(rate).padStart(7) + String(amount).padStart(8);
  const line = "-".repeat(W);
  const p = billParts(shop, o);

  return [
    ...center(shop.name),
    ...p.head.flatMap(center),
    line,
    ...p.info,
    line,
    cols("Item", "Qty", "Rate", "Total"),
    line,
    ...o.items.flatMap((i) => {
      const [first, ...rest] = wrap(i.name, 14);
      return [cols(first, i.qty, i.price, money(i.price * i.qty)), ...rest];
    }),
    line,
    p.count,
    line,
    ...p.sums.map(([a, b]) => pair(a.slice(0, 20), b)),
    line,
    pair("TOTAL", `Rs ${p.total}`),
    line,
    ...String(p.s.footer || "Thank you!").split("\n").flatMap(center),
    "\n\n\n",
  ].join("\n");
}

const printerBytes = (text) => new TextEncoder().encode("\x1B@" + text);

const safe = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");

function printPopup(shop, o) {
  const p = billParts(shop, o);
  const rows = o.items
    .map((i) => `<tr><td>${safe(i.name)}</td><td>${i.qty}</td><td>${i.price}</td><td>${money(i.price * i.qty)}</td></tr>`)
    .join("");
  const sums = p.sums.map(([a, b]) => `<div class="pair"><span>${safe(a)}</span><span>${b}</span></div>`).join("");

  // "Scan to pay" QR with the bill amount, only if the shop saved a UPI ID
  let qr = "";
  if (p.s.upiId) {
    const link = `upi://pay?pa=${encodeURIComponent(p.s.upiId)}&pn=${encodeURIComponent(shop.name)}&am=${p.total}&cu=INR`;
    qr = `<div class="c">${renderToStaticMarkup(createElement(QRCodeSVG, { value: link, size: 120 }))}<br>Scan to pay Rs ${p.total}</div>`;
  }

  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  frame.srcdoc = `<style>
      @page { margin: 0; }
      body { width: 48mm; margin: 0 auto; font: 10px monospace; color: #000; }
      h3 { font-size: 18px; margin: 4px 0; }
      .c { text-align: center; }
      hr { border: 0; border-top: 1px dashed #000; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 2px 0 2px 3px; vertical-align: top; text-align: right; }
      td:first-child { padding-left: 0; text-align: left; }
      .pair { display: flex; justify-content: space-between; }
      .total { font-size: 16px; font-weight: bold; }
      .footer { white-space: pre-line; }
    </style>
    <div class="c"><h3>${safe(shop.name)}</h3>${p.head.map(safe).join("<br>")}</div>
    <hr>${p.info.map(safe).join("<br>")}<hr>
    <table><tr><td>Item</td><td>Qty</td><td>Rate</td><td>Total</td></tr>${rows}</table>
    <hr>${p.count}<hr>${sums}<hr>
    <div class="pair total"><span>Total</span><span>₹${p.total}</span></div><hr>
    <div class="c footer">${safe(p.s.footer || "Thank you!")}</div>
    ${qr}`;
  frame.onload = () => {
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.appendChild(frame);
}

export async function printBill(o, method = getMethod()) {
  if (method === "station") return api.requestPrint(o._id);
  const shop = await api.getMine();
  if (method === "system") return printPopup(shop, o);

  const text = billText(shop, o);
  if (method === "bluetooth") return sendBluetooth(printerBytes(text));
  if (method === "serial") return sendSerial(printerBytes(text));
  if (method === "share") {
    if (!navigator.share) throw new Error("This browser cannot share");
    return navigator.share({ text });
  }
  // RawBT: hand the bill to the Android app
  const binary = String.fromCharCode(...printerBytes(text));
  window.location.href = `intent:base64,${btoa(binary)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}