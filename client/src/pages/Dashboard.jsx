import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { api, setToken, assetUrl } from "../api";
import BillSettings from "./BillSettings";
const LINK_FIELDS = [
  ["instagram", "Instagram", "https://instagram.com/yourshop"],
  ["facebook", "Facebook", "https://facebook.com/yourshop"],
  ["whatsapp", "WhatsApp number", "919876543210 (with country code)"],
  ["youtube", "YouTube", "https://youtube.com/@yourshop"],
  ["maps", "Google Maps location", "Paste the share link from Google Maps"],
    ["review", "Google review link", "Paste your Google review link"],
  ["website", "Your own website (optional)", "https://yourshop.com"],
];
function guessFoodType(name = "") {
  const n = name.toLowerCase().replace(/non[\s-]?veg(etarian)?/g, "nonveg");
  const meat = /\b(nonveg|chicken|mutton|lamb|fish|prawns?|jhinga|crab|murg|gosht|keema|pepperoni|bacon|ham|salami|sausage|tangdi)\b/.test(n);
  const veg = /\b(veg|vegetable|vegetarian|soya)\b/.test(n);
  if (meat && veg) return ""; // not clear, the owner decides
  if (meat) return "nonveg";
  if (/\b(eggs?|omelette|anda)\b/.test(n)) return "egg";
  if (veg || /\b(paneer|aloo|potato|mushroom|corn|dal|gobi|broccoli|chaap)\b/.test(n)) return "veg";
  return "";
}
export default function Dashboard() {
  const navigate = useNavigate();
  const [b, setB] = useState(null);
  const [note, setNote] = useState("");
  const [bulk, setBulk] = useState("");
  const [showBill, setShowBill] = useState(false);

  useEffect(() => {
    api.getMine().then(setB).catch(() => {
      setToken(null);
      navigate("/login");
    });
  }, []);

  if (!b) return <p className="center">Loading...</p>;

  const publicUrl = `${window.location.origin}/b/${b.slug}`;
  const flash = (text) => {
    setNote(text);
    setTimeout(() => setNote(""), 2500);
  };

  const setField = (key, value) => setB({ ...b, [key]: value });
  const setLink = (key, value) => setB({ ...b, links: { ...b.links, [key]: value } });
  const setHour = (i, time) => setField("hours", b.hours.map((h, n) => (n === i ? { ...h, time } : h)));
  const setService = (i, key, value) =>
    setField("services", b.services.map((s, n) => (n === i ? { ...s, [key]: value } : s)));
  const setMenuItem = (i, key, value) =>
    setField("menu", (b.menu || []).map((m, n) => (n === i ? { ...m, [key]: value } : m)));
  function addBulk() {
    const items = bulk.split("\n").map((line) => {
      const [section, category, name, price, foodType] = line.split("|").map((x) => x.trim());
      return { section, category, name, price, foodType: foodType || "", available: true };
    }).filter((d) => d.name && d.price && !isNaN(d.price) && ["", "veg", "egg", "nonveg"].includes(d.foodType));
    setField("menu", [...(b.menu || []), ...items]);
    setBulk("");
    flash(`${items.length} dishes added. Now click Save changes`);
  }
  async function save() {
    try {
      const { name, description, phone, hours, services, links, tableOrdering, tableCount, menu, menuNote, open247, showQr, billSettings } = b;
      const saved = await api.saveMine({
        name, description, phone, hours, links, tableOrdering, tableCount, menu, menuNote, open247, showQr, billSettings,
        services: services.filter((s) => s.name?.trim()),
      });
      setB(saved);
      flash("Changes saved");
    } catch (err) {
      flash(err.message);
    }
  }

  async function upload(field, file) {
    if (!file) return;
    const fd = new FormData();
    fd.append(field, file);
    try {
      const saved = await api.uploadImages(fd);
      // update only the images so unsaved text edits are not lost
           setB((prev) => ({ ...prev, logoUrl: saved.logoUrl, coverUrl: saved.coverUrl, qrUrl: saved.qrUrl }));
    } catch (err) {
      flash(err.message);
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(publicUrl);
    flash("Link copied");
  }

  function logout() {
    setToken(null);
    navigate("/login");
  }

  return (
    <div className="dash">
           <header className="dash-top">
        <strong className="brand">fastNFC</strong>
        <div className="row">
          {b.tableOrdering && <Link className="btn" to="/orders">Orders</Link>}
          {b.tableOrdering && (
            <button className="btn ghost" onClick={() => setShowBill(!showBill)}>
              {showBill ? "Close bill settings" : "Bill settings"}
            </button>
          )}
          <Link className="btn ghost" to={`/b/${b.slug}`} target="_blank">View my page</Link>
          <button className="btn ghost" onClick={logout}>Log out</button>
        </div>
      </header>

      {showBill && (
        <div style={{ marginBottom: "1.2rem" }}>
          <BillSettings value={b.billSettings} onChange={(v) => setField("billSettings", v)} />
        </div>
      )}

      <div className="dash-grid">
        <div className="stack">
          <section className="panel">
            <h2>Business details</h2>
            <label>Business name
              <input value={b.name} onChange={(e) => setField("name", e.target.value)} />
            </label>
            <label>Description
              <textarea rows={3} value={b.description} onChange={(e) => setField("description", e.target.value)}
                placeholder="What you sell and what makes you different" />
            </label>
            <label>Phone number
              <input value={b.phone} onChange={(e) => setField("phone", e.target.value)} placeholder="+91 98765 43210" />
            </label>
          </section>

          <section className="panel">
            <h2>Logo and cover photo</h2>
            <div className="images">
              <label className="upload">
                {b.logoUrl ? <img src={assetUrl(b.logoUrl)} alt="Logo" className="logo-prev" /> : <span>Add logo</span>}
                <input type="file" accept="image/*" hidden onChange={(e) => upload("logo", e.target.files[0])} />
              </label>
              <label className="upload wide">
                {b.coverUrl ? <img src={assetUrl(b.coverUrl)} alt="Cover" /> : <span>Add cover photo</span>}
                <input type="file" accept="image/*" hidden onChange={(e) => upload("cover", e.target.files[0])} />
              </label>
            </div>
            <p className="muted small">PNG, JPG or WebP, up to 3 MB. Images upload as soon as you choose them.</p>
          </section>

          <section className="panel">
            <h2>Social and contact links</h2>
            {LINK_FIELDS.map(([key, label, placeholder]) => (
              <label key={key}>{label}
                <input value={b.links[key] || ""} placeholder={placeholder}
                  onChange={(e) => setLink(key, e.target.value)} />
              </label>
            ))}
          </section>

          <section className="panel">
            <h2>Services or menu</h2>
            {b.services.map((s, i) => (
              <div className="row" key={i}>
                <input value={s.name || ""} placeholder="Item or service" onChange={(e) => setService(i, "name", e.target.value)} />
                <input className="price" value={s.price || ""} placeholder="Price" onChange={(e) => setService(i, "price", e.target.value)} />
                <button className="btn ghost" onClick={() => setField("services", b.services.filter((_, n) => n !== i))}>Remove</button>
              </div>
            ))}
            <button className="btn ghost" onClick={() => setField("services", [...b.services, { name: "", price: "" }])}>
              Add an item
            </button>
          </section>

          <section className="panel">
            <h2>Business hours</h2>
            <label className="check">
              <input type="checkbox" checked={!!b.open247}
                onChange={(e) => setField("open247", e.target.checked)} />
              Open 24 hours, 7 days
            </label>
            {!b.open247 && b.hours.map((h, i) => (
              <label className="hour" key={h.day}>{h.day}
                <input value={h.time} onChange={(e) => setHour(i, e.target.value)} placeholder="9:00 AM - 6:00 PM, or Closed" />
              </label>
            ))}
          </section>

          <section className="panel">
            <h2>QR code</h2>
            <label className="check">
              <input type="checkbox" checked={!!b.showQr}
                onChange={(e) => setField("showQr", e.target.checked)} />
              Show my QR on my page
            </label>
            {b.showQr && (
              <label className="upload">
                {b.qrUrl ? <img src={assetUrl(b.qrUrl)} alt="QR" style={{ objectFit: "contain" }} /> : <span>Add QR image</span>}
                <input type="file" accept="image/*" hidden onChange={(e) => upload("qr", e.target.files[0])} />
              </label>
            )}
          </section>
          <section className="panel">
            <h2>Extra features</h2>
            <label className="check">
              <input
                type="checkbox"
                checked={!!b.tableOrdering}
                onChange={(e) => setField("tableOrdering", e.target.checked)}
              />
              Table ordering (for cafes and restaurants)
            </label>
            <p className="muted small">
              Customers tap the card on their table, pick items from your menu, and you accept the
              order. Leave this off for gyms, shops and other businesses.
            </p>
          </section>
          {b.tableOrdering && (
            
            <>
            
            
              <section className="panel">
                <h2>Restaurant menu (for table orders)</h2>
                {(b.menu || []).map((item, i) => (
                  <div className="row" key={item._id || i}>
                    <input
                      value={item.name || ""}
                      placeholder="Dish name"
                      onChange={(e) => setMenuItem(i, "name", e.target.value)}
                    />
                    <input
                      className="price"
                      type="number"
                      min="0"
                      value={item.price ?? ""}
                      placeholder="Price"
                      onChange={(e) => setMenuItem(i, "price", e.target.value)}
                    />
                    <input
                      value={item.section || ""}
                      placeholder="Menu type, e.g. Chinese (optional)"
                      onChange={(e) => setMenuItem(i, "section", e.target.value)}
                    />
                    <input
                      value={item.category || ""}
                      placeholder="Category, e.g. Starters"
                      onChange={(e) => setMenuItem(i, "category", e.target.value)}
                    />
                    <select
                      value={item.foodType || ""}
                      onChange={(e) => setMenuItem(i, "foodType", e.target.value)}
                    >
                      <option value="">No mark</option>
                      <option value="veg">Veg</option>
                      <option value="egg">Egg</option>
                      <option value="nonveg">Non-veg</option>
                    </select>
                                        <input
                      value={item.description || ""}
                      placeholder="Description (optional)"
                      onChange={(e) => setMenuItem(i, "description", e.target.value)}
                    />
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={item.available !== false}
                        onChange={(e) => setMenuItem(i, "available", e.target.checked)

                        }


                      />

                      Available
                    </label>
                    <button
                      className="btn ghost"
                      onClick={() => setField("menu", b.menu.filter((_, n) => n !== i))

                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <textarea rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)}
                  placeholder="Menu type | Category | Dish | Price | veg/egg/nonveg" />
                <button className="btn ghost" onClick={addBulk}>Add all</button>
                <button
                  className="btn ghost"
                  onClick={() =>
                    setField("menu", [...(b.menu || []), { name: "", price: "", section: "", category: "", foodType: "", available: true }])
                  }
                >
                  Add a dish
                </button>
                                <button className="btn ghost" onClick={() => {
                  const menu = (b.menu || []).map((m) => ({ ...m, foodType: m.foodType || guessFoodType(m.name) }));
                  setField("menu", menu);
                  flash(`${menu.filter((m) => !m.foodType).length} dishes still have no mark. Check them, then save`);
                }}>
                  Fill marks
                </button>
                <p className="muted small">Every dish needs a name and a price. Incomplete rows are dropped when you save.</p>
                                <label>Menu note (optional)
                  <textarea rows={4} value={b.menuNote || ""} onChange={(e) => setField("menuNote", e.target.value)}
                    placeholder="Allergy advisory, taxes, etc." />
                </label>
              </section>

              <section className="panel">
                <h2>Tables</h2>
                <label>Number of tables
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={b.tableCount ?? 0}
                    onChange={(e) => setField("tableCount", e.target.value)}
                  />
                </label>
                <p className="muted small">
                  Save your changes, then write each table's link onto its own NFC card, or print its QR code.
                </p>
                <div className="tables">
                  {Array.from({ length: Math.min(100, Number(b.tableCount) || 0) }, (_, i) => i + 1).map((n) => {
                    const link = `${publicUrl}/table/${n}`;
                    return (
                      <div className="table-card" key={n}>
                        <strong>Table {n}</strong>
                        <QRCodeSVG value={link} size={96} />
                        <button
                          className="btn ghost"
                          onClick={() => navigator.clipboard.writeText(link).then(() => flash(`Table ${n} link copied`))}
                        >
                          Copy link
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>

        <aside className="side">
          <section className="panel">
            <h2>Your NFC and QR link</h2>
            <div className="qr"><QRCodeSVG value={publicUrl} size={168} /></div>
            <p className="link-box">{publicUrl}</p>
            <button className="btn" onClick={copyLink}>Copy link</button>
            <p className="muted small">Write this link to your NFC tag, and print the QR code as a backup.</p>
          </section>
        </aside>
      </div>

      <div className="savebar">
        <span>{note}</span>
        <button className="btn" onClick={save}>Save changes</button>
      </div>
    </div>
  );
}