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
const EDITABLE = ["name", "description", "phone", "hours", "services", "links", "tableOrdering", "tableCount", "menu"];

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
          category: (i.category || "").trim(),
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
  upload.fields([{ name: "logo", maxCount: 1 }, { name: "cover", maxCount: 1 }]),
  wrap(async (req, res) => {
    const update = {};
    if (req.files?.logo) update.logoUrl = await uploadToCloud(req.files.logo[0].buffer);
    if (req.files?.cover) update.coverUrl = await uploadToCloud(req.files.cover[0].buffer);
    if (!Object.keys(update).length)
      return res.status(400).json({ message: "Upload a PNG, JPG or WebP image under 3 MB" });
    const business = await Business.findOneAndUpdate({ owner: req.userId }, update, { new: true });
    res.json(business);
  })
);

module.exports = router;