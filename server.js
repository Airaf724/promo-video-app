import express from "express";
import multer from "multer";
import fs from "fs";
import cors from "cors";
import { v2 as cloudinary } from "cloudinary";
import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Add this BEFORE your routes
dotenv.config();
const app = express();
app.use(express.static(path.join(__dirname, "public")));
app.use(cors());
app.use(express.json());

const upload = multer({ dest: "uploads/" });

// ─── Cloudinary Config ────────────────────────────────────────────────────────
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ─── MongoDB Connection ───────────────────────────────────────────────────────
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch((err) => console.error("❌ MongoDB connection error:", err));

// ─── Video Schema & Model ─────────────────────────────────────────────────────
const videoSchema = new mongoose.Schema(
  {
    videoUrl: { type: String, default: "" },
    publicId: { type: String, default: "" },
  },
  { timestamps: true },
);

const Video = mongoose.model("Video", videoSchema);

// Helper: get the single video document (we only ever store one)
const getVideoDoc = async () => {
  let doc = await Video.findOne();
  if (!doc) doc = await Video.create({ videoUrl: "", publicId: "" });
  return doc;
};

// ─── Routes ───────────────────────────────────────────────────────────────────

// GET current video
app.get("/video", async (req, res) => {
  try {
    const doc = await getVideoDoc();
    res.json({ videoUrl: doc.videoUrl, publicId: doc.publicId });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch video" });
  }
});

// POST upload / replace video
app.post("/upload", upload.single("video"), async (req, res) => {
  try {
    const doc = await getVideoDoc();

    // Delete old video from Cloudinary if exists
    if (doc.publicId) {
      await cloudinary.uploader.destroy(doc.publicId, {
        resource_type: "video",
      });
    }

    // Upload new video to Cloudinary
    const result = await cloudinary.uploader.upload(req.file.path, {
      resource_type: "video",
    });

    // Delete local temp file
    fs.unlinkSync(req.file.path);

    // Save to MongoDB
    doc.videoUrl = result.secure_url;
    doc.publicId = result.public_id;
    await doc.save();

    res.json({ videoUrl: doc.videoUrl, publicId: doc.publicId });
  } catch (error) {
    console.error("Upload error:", error);
    // Clean up temp file if it exists
    if (req.file?.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ error: "Failed to upload video" });
  }
});

// DELETE video
app.delete("/delete", async (req, res) => {
  try {
    const doc = await getVideoDoc();

    if (doc.publicId) {
      await cloudinary.uploader.destroy(doc.publicId, {
        resource_type: "video",
      });
    }

    doc.videoUrl = "";
    doc.publicId = "";
    await doc.save();

    res.json({ msg: "Deleted successfully" });
  } catch (error) {
    console.error("Delete error:", error);
    res.status(500).json({ error: "Failed to delete video" });
  }
});

// ─── Start Server ─────────────────────────────────────────────────────────────
app.listen(5000, () =>
  console.log("🚀 Server running on http://localhost:5000"),
);
