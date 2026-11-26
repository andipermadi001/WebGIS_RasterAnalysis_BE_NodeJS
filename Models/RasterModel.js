import mongoose from "mongoose";
// models/Raster.js

const rasterSchema = new mongoose.Schema({
  filename: {
    type: String,
    required: true,
  },
  url: {
    type: String, // link Supabase storage
    required: true,
  },
  mimeType: {
    type: String,
    default: "image/tiff",
  },
  size: {
    type: Number, // file size dalam byte
  },
  uploadedAt: {
    type: Date,
    default: Date.now,
  },

  // user terkait
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User", // referensi ke user login (kalau ada)
    default: null,
  },

  // penanda apakah ini guest upload
  isGuest: {
    type: Boolean,
    default: true,
  },

  // penanda apakah file sudah dianalisis
  doneAnalyze: {
    type: Boolean,
    default: false,
  },

  bounds: {
    type: [[Number]], // [[SW_lat, SW_lng], [NE_lat, NE_lng]]
    required: true,
  },
});

export default mongoose.model("RasterImages", rasterSchema);
