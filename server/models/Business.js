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
            // details printed on the bill, different for every shop
    billSettings: {
      tagline: { type: String, default: "", trim: true },
      address: { type: String, default: "", trim: true },
      gstNumber: { type: String, default: "", trim: true },
      fssaiNumber: { type: String, default: "", trim: true },
      extraLines: [{ _id: false, label: String, value: String }], // licence no. etc.
      gstPercent: { type: Number, default: 0, min: 0, max: 50 }, // bill shows half CGST, half SGST
      charges: [
        {
          _id: false,
          name: String,
          kind: { type: String, enum: ["percent", "amount"], default: "percent" },
          value: { type: Number, default: 0, min: 0 },
        },
      ],
      upiId: { type: String, default: "", trim: true }, // for "Scan to pay" QR
      footer: { type: String, default: "" }, // offers, thank you message
    },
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
