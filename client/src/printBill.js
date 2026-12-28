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

// plain text bill, 32 characters wide (58mm paper)
function billText(shop, o) {
  const W = 32;
  const center = (t) => " ".repeat(Math.max(0, Math.floor((W - t.length) / 2))) + t;
  const row = (left, right) => {
    const room = W - right.length - 1;
    const lines = [];
    while (left.length > room) {
      lines.push(left.slice(0, room));
      left = left.slice(room);
    }
    lines.push(left.padEnd(room) + " " + right);
    return lines.join("\n");
  };
  const line = "-".repeat(W);
  return [
    center(shop.name),
    center(`Table ${o.table}`),
    center(new Date(o.createdAt).toLocaleString("en-IN")),
    line,
    ...o.items.map((i) => row(`${i.qty} x ${i.name}`, `Rs ${i.price * i.qty}`)),
    line,
    row("TOTAL", `Rs ${o.total}`),
    "",
    center("Thank you!"),
    "\n\n\n",
  ].join("\n");
}

const printerBytes = (text) => new TextEncoder().encode("\x1B@" + text);

const safe = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");

function printPopup(shop, o) {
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
