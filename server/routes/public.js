const router = require("express").Router();
const wrap = require("../middleware/wrap");
const Business = require("../models/Business");
const Order = require("../models/Order");

// No login needed: this is what a customer sees after tapping the NFC tag
router.get(
  "/:slug",
  wrap(async (req, res) => {
    const business = await Business.findOne({ slug: req.params.slug }).select(
      "-owner -createdAt -updatedAt -__v"
    );
    if (!business) return res.status(404).json({ message: "Business not found" });
    res.json(business);
  })
);

// A customer places an order from a table
router.post(
  "/:slug/orders",
  wrap(async (req, res) => {
    const business = await Business.findOne({ slug: req.params.slug });
    if (!business || !business.tableOrdering)
      return res.status(404).json({ message: "Ordering is not available here" });

    const table = parseInt(req.body.table, 10);
    if (!Number.isInteger(table) || table < 1 || table > business.tableCount)
      return res.status(400).json({ message: "This table does not exist" });

    // the server looks up every dish and price itself; it never trusts prices sent by the phone
    const requested = Array.isArray(req.body.items) ? req.body.items.slice(0, 30) : [];
    const items = [];
    for (const line of requested) {
      const dish = line?.id ? business.menu.id(line.id) : null;
      const qty = parseInt(line?.qty, 10);
      if (!dish || !dish.available || !(qty >= 1 && qty <= 20))
        return res.status(400).json({ message: "Some items are no longer available. Please refresh the menu." });
      items.push({ name: dish.name, price: dish.price, qty });
    }
    if (!items.length) return res.status(400).json({ message: "Your order is empty" });

    // stops spam: at most 3 orders from one table can wait for the cafe at the same time
    const waiting = await Order.countDocuments({
      business: business._id,
      table,
      status: "new",
      createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) },
    });
    if (waiting >= 3)
      return res.status(429).json({ message: "Your earlier orders are still waiting for the cafe. Please wait a moment." });

    const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const order = await Order.create({ business: business._id, table, items, total });
    res.status(201).json({ id: order._id, status: order.status, total: order.total });
  })
);

// The customer's phone checks how its order is going
router.get(
  "/:slug/orders/:id",
  wrap(async (req, res) => {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ message: "Order not found" });
    const business = await Business.findOne({ slug: req.params.slug }).select("_id");
    if (!business) return res.status(404).json({ message: "Order not found" });
    const order = await Order.findOne({ _id: req.params.id, business: business._id }).select(
      "status table total items createdAt"
    );
    if (!order) return res.status(404).json({ message: "Order not found" });
    res.json(order);
  })
);

module.exports = router;