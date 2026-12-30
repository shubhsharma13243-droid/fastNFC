const mongoose = require("mongoose");

// a table asking for the waiter; it removes itself after 30 minutes
const waiterCallSchema = new mongoose.Schema({
  business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", required: true },
  table: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now, expires: 30 * 60 },
});

// only one waiting call per table, so tapping many times does not make many calls
waiterCallSchema.index({ business: 1, table: 1 }, { unique: true });

module.exports = mongoose.model("WaiterCall", waiterCallSchema);