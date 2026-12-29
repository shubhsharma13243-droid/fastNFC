const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    table: { type: Number, required: true },
    items: [{ _id: false, name: String, price: Number, qty: Number }],
    total: { type: Number, required: true },
        discount: { type: Number, default: 0, min: 0 }, // in rupees
    status: { type: String, enum: ["new", "accepted", "served", "rejected"], default: "new" },
    printRequested: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);