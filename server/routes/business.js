const Order = require("../models/Order");
const WaiterCall = require("../models/WaiterCall");
const router = require("express").Router();
const multer = require("multer");
const auth = require("../middleware/auth");
const wrap = require("../middleware/wrap");
const Business = require("../models/Business");
const uploadToCloud = require("../utils/cloudinary");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 }, // 3 MB
  fileFilter: (req, file, cb) => cb(null, /^image\/(png|jpe?g|webp)$/.test(file.mimetype)),
});

router.use(auth); // every route below needs a logged-in owner

router.get(
  "/me",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId });
    if (!business) return res.status(404).json({ message: "Business not found" });
    res.json(business);
  })
);

// Only these fields can be changed from the dashboard (slug and owner stay fixed)
const EDITABLE = ["name", "description", "phone", "hours", "services", "links", "tableOrdering", "tableCount", "menu", "menuNote", "open247", "showQr", "billSettings"];
router.put(
  "/me",
  wrap(async (req, res) => {
    const update = {};
    EDITABLE.forEach((f) => {
      if (req.body[f] !== undefined) update[f] = req.body[f];
    });

    if (update.tableOrdering !== undefined) update.tableOrdering = Boolean(update.tableOrdering);

    if (update.tableCount !== undefined)
      update.tableCount = Math.min(100, Math.max(0, parseInt(update.tableCount, 10) || 0));

    // keep only complete dishes and clean them up before saving
    if (Array.isArray(update.menu))
      update.menu = update.menu
        .filter((i) => i.name?.trim() && String(i.price).trim() !== "" && Number(i.price) >= 0)
                .map((i) => ({
          _id: i._id,
          name: i.name.trim(),
          price: Number(i.price),
          section: (i.section || "").trim(),
          category: (i.category || "").trim(),
          foodType: i.foodType || "",
          description: (i.description || "").trim(),
          available: i.available !== false,
        }));
    
    const business = await Business.findOneAndUpdate({ owner: req.userId }, update, {
      new: true,
      runValidators: true,
    });
    res.json(business);
  })
);
router.post(
  "/me/images",
   upload.fields([{ name: "logo", maxCount: 1 }, { name: "cover", maxCount: 1 }, { name: "qr", maxCount: 1 }]),
  wrap(async (req, res) => {
    const update = {};
    if (req.files?.logo) update.logoUrl = await uploadToCloud(req.files.logo[0].buffer);
    if (req.files?.cover) update.coverUrl = await uploadToCloud(req.files.cover[0].buffer);
        if (req.files?.qr) update.qrUrl = await uploadToCloud(req.files.qr[0].buffer);
    if (!Object.keys(update).length)
      return res.status(400).json({ message: "Upload a PNG, JPG or WebP image under 3 MB" });
    const business = await Business.findOneAndUpdate({ owner: req.userId }, update, { new: true });
    res.json(business);
  })
);
// the cafe's orders from the last 24 hours
router.get(
  "/me/orders",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business) return res.status(404).json({ message: "Business not found" });
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const orders = await Order.find({
      business: business._id,
      $or: [{ createdAt: { $gte: since } }, { status: { $in: ["new", "accepted"] } }],
    })
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(orders);
  })
);

// the owner accepts, rejects or serves an order
router.patch(
  "/me/orders/:id",
  wrap(async (req, res) => {
    const { status } = req.body;
    if (!["accepted", "served", "rejected"].includes(status))
      return res.status(400).json({ message: "Bad status" });
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ message: "Order not found" });

    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business) return res.status(404).json({ message: "Business not found" });

    // the business filter means an owner can only change their own orders
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, business: business._id },
      { status },
      { new: true }
    );
    if (!order) return res.status(404).json({ message: "Order not found" });
    res.json(order);
  })
);
// any device asks for a bill to be printed
router.post(
  "/me/orders/:id/print",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business || !/^[a-f0-9]{24}$/i.test(req.params.id))
      return res.status(404).json({ message: "Order not found" });
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, business: business._id },
      { printRequested: true },
      { new: true }
    );
    if (!order) return res.status(404).json({ message: "Order not found" });
    res.json(order);
  })
);

// the print station takes the job, so one request prints only once
router.post(
  "/me/orders/:id/print-claim",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business || !/^[a-f0-9]{24}$/i.test(req.params.id))
      return res.status(404).json({ message: "Order not found" });
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, business: business._id, printRequested: true },
      { printRequested: false },
      { new: true }
    );
    res.json({ claimed: Boolean(order) });
  })
);
// the owner changes the items or discount before printing
router.patch(
  "/me/orders/:id/items",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business || !/^[a-f0-9]{24}$/i.test(req.params.id))
      return res.status(404).json({ message: "Order not found" });

    // keep only complete rows
    const items = (Array.isArray(req.body.items) ? req.body.items : [])
      .map((i) => ({
        name: String(i?.name || "").trim(),
        price: i?.price === "" ? NaN : Number(i?.price),
        qty: Math.floor(Number(i?.qty)),
      }))
      .filter((i) => i.name && i.price >= 0 && i.qty > 0);
    if (!items.length) return res.status(400).json({ message: "The bill needs at least one item" });

    // the server does the adding, not the browser
    const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const discount = Math.min(total, Math.max(0, Number(req.body.discount) || 0));

    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, business: business._id },
      { items, total, discount },
      { new: true, runValidators: true }
    );
    if (!order) return res.status(404).json({ message: "Order not found" });
    res.json(order);
  })
);
// tables that are waiting for a waiter, oldest first
router.get(
  "/me/calls",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business) return res.status(404).json({ message: "Business not found" });
    res.json(await WaiterCall.find({ business: business._id }).sort({ createdAt: 1 }));
  })
);

// the waiter has gone to the table
router.delete(
  "/me/calls/:id",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business || !/^[a-f0-9]{24}$/i.test(req.params.id))
      return res.status(404).json({ message: "Call not found" });
    await WaiterCall.deleteOne({ _id: req.params.id, business: business._id });
    res.json({ done: true });
  })
);
// all orders of one day, for the day total and PDF
router.get(
  "/me/day",
  wrap(async (req, res) => {
    const business = await Business.findOne({ owner: req.userId }).select("_id");
    if (!business) return res.status(404).json({ message: "Business not found" });

    const from = new Date(req.query.from);
    const to = new Date(req.query.to);
    if (isNaN(from) || isNaN(to)) return res.status(400).json({ message: "Bad date" });

    const orders = await Order.find({
      business: business._id,
      createdAt: { $gte: from, $lt: to },
    }).sort({ createdAt: 1 });
    res.json(orders);
  })
);
module.exports = router;