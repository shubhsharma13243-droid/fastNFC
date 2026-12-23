const mongoose = require("mongoose");

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const businessSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    slug: { type: String, required: true, unique: true }, // the part after /b/ in the NFC link
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    phone: { type: String, default: "" },
    logoUrl: { type: String, default: "" },
    coverUrl: { type: String, default: "" },

        open247: { type: Boolean, default: false },
            qrUrl: { type: String, default: "" },
    showQr: { type: Boolean, default: false },
    hours: {
      type: [{ _id: false, day: String, time: String }],
      default: () => DAYS.map((day) => ({ day, time: "9:00 AM - 6:00 PM" })),
    },
    services: [{ _id: false, name: String, price: String }],
     // NEW: table ordering for cafes and restaurants (off by default)
    tableOrdering: { type: Boolean, default: false },
    tableCount: { type: Number, default: 0, min: 0, max: 100 },
        menuNote: { type: String, default: "", trim: true },
    menu: [
      {
        name: { type: String, required: true, trim: true },
        price: { type: Number, required: true, min: 0 },
         section: { type: String, default: "", trim: true },
        category: { type: String, default: "" },
                description: { type: String, default: "", trim: true },
        available: { type: Boolean, default: true },
         foodType: { type: String, enum: ["", "veg", "egg", "nonveg"], default: "" },
             
      },
    ],
    
    links: {
      instagram: { type: String, default: "" },
      facebook: { type: String, default: "" },
      whatsapp: { type: String, default: "" },
      youtube: { type: String, default: "" },
      maps: { type: String, default: "" },
            review: { type: String, default: "" },
      website: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Business", businessSchema);
