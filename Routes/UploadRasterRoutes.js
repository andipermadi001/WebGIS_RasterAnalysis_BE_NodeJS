import express from "express";
import { fromArrayBuffer, fromUrl } from "geotiff";
import supabase from "../Utils/supabaseClient.js";
import Raster from "../Models/RasterModel.js";
import { authMiddleware, optionalAuth } from "../Middleware/authMiddleware.js";
import { uploadSingle } from "../Middleware/uploadSingle.js";

const Routes = express.Router();
const BUCKET = process.env.SUPABASE_BUCKET || "rasters";

// ---------- helpers ----------

const isTif = (name = "") => /\.tiff?$/i.test(name);

// buang karakter aneh dari nama file agar aman dipakai sebagai key storage
const safeName = (name) =>
  String(name)
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "_")
    .slice(-120);

// [[SW_lat, SW_lng], [NE_lat, NE_lng]] dari GeoTIFF image; null jika tidak ada info geo
const boundsFromImage = (image) => {
  try {
    const [minX, minY, maxX, maxY] = image.getBoundingBox();
    if (![minX, minY, maxX, maxY].every(Number.isFinite)) return null;
    return [
      [minY, minX],
      [maxY, maxX],
    ];
  } catch {
    return null;
  }
};

const removeFromStorage = (key) =>
  supabase.storage
    .from(BUCKET)
    .remove([key])
    .catch((err) => console.warn("⚠️ Gagal hapus file storage:", err.message));

// Hapus raster lama milik user (kecuali yang baru) → 1 user = 1 raster
const removeOldRasters = async (userId, exceptId) => {
  const olds = await Raster.find({ userId, _id: { $ne: exceptId } });
  for (const old of olds) {
    await removeFromStorage(old.filename);
    await Raster.deleteOne({ _id: old._id });
  }
};

// ---------- GET /api/images/rasters ----------

Routes.get("/rasters", optionalAuth, async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Please log in to access raster data",
        data: [],
      });
    }

    const rasters = await Raster.find({ userId: req.user.id }).sort({
      uploadedAt: -1,
    });

    res.status(200).json({
      success: true,
      message: "Rasters fetched successfully",
      data: rasters,
    });
  } catch (error) {
    console.error("❌ Error fetching rasters:", error);
    res.status(500).json({
      success: false,
      message: "Error fetching rasters",
      error: error.message,
    });
  }
});

// ---------- Upload besar (disarankan): 2 langkah, file TIDAK lewat Vercel ----------
// 1) POST /upload-raster/sign      → dapat signed upload URL
//    (frontend upload langsung ke Supabase dengan token tsb)
// 2) POST /upload-raster/complete  → backend baca bounds + simpan metadata

Routes.post("/upload-raster/sign", authMiddleware, async (req, res) => {
  try {
    const { filename } = req.body ?? {};
    if (!filename || !isTif(filename)) {
      return res.status(400).json({
        success: false,
        message: "filename wajib diisi dan harus berekstensi .tif / .tiff",
      });
    }

    // path diawali userId supaya user hanya bisa "klaim" file miliknya sendiri
    const path = `${req.user.id}/${Date.now()}-${safeName(filename)}`;

    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUploadUrl(path);
    if (error) throw error;

    res.status(200).json({
      success: true,
      data: {
        bucket: BUCKET,
        path: data.path ?? path,
        token: data.token,
        signedUrl: data.signedUrl,
      },
    });
  } catch (error) {
    console.error("❌ Error membuat signed URL:", error);
    res.status(500).json({
      success: false,
      message: "Error membuat signed upload URL",
      error: error.message,
    });
  }
});

Routes.post("/upload-raster/complete", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const { path } = req.body ?? {};

    if (
      typeof path !== "string" ||
      !path.startsWith(`${userId}/`) ||
      path.includes("..")
    ) {
      return res
        .status(400)
        .json({ success: false, message: "path tidak valid" });
    }

    // idempotent: kalau sudah pernah disimpan, kembalikan yang ada
    const existing = await Raster.findOne({ filename: path, userId });
    if (existing) {
      return res.status(200).json({
        success: true,
        message: "Raster sudah tersimpan",
        data: existing,
      });
    }

    const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path);
    const url = pub?.publicUrl;
    if (!url) throw new Error("Gagal mendapatkan public URL dari Supabase");

    // pastikan file benar-benar sudah ada di storage + ambil ukurannya
    const head = await fetch(url, { method: "HEAD" });
    if (!head.ok) {
      return res.status(400).json({
        success: false,
        message: "File belum ada di storage. Upload dulu sebelum complete.",
      });
    }
    const size = Number(head.headers.get("content-length")) || undefined;

    // baca header GeoTIFF lewat HTTP range request (tidak mengunduh seluruh file)
    let bounds = null;
    try {
      const tiff = await fromUrl(url);
      const image = await tiff.getImage();
      bounds = boundsFromImage(image);
    } catch (err) {
      console.warn("⚠️ Gagal membaca GeoTIFF:", err.message);
    }

    if (!bounds) {
      await removeFromStorage(path);
      return res.status(422).json({
        success: false,
        message:
          "File bukan GeoTIFF yang valid / tidak punya informasi koordinat (georeference).",
      });
    }

    const raster = await Raster.create({
      filename: path,
      url,
      mimeType: "image/tiff",
      size,
      userId,
      isGuest: false,
      doneAnalyze: false,
      bounds,
    });

    await removeOldRasters(userId, raster._id);

    res.status(200).json({
      success: true,
      message: "Raster uploaded and replaced successfully",
      data: raster,
    });
  } catch (error) {
    console.error("❌ Error complete upload raster:", error);
    res.status(500).json({
      success: false,
      message: "Error completing raster upload",
      error: error.message,
    });
  }
});

// ---------- Upload langsung (lama): hanya untuk file ≤ 4 MB ----------

Routes.post("/upload-raster", authMiddleware, uploadSingle, async (req, res) => {
  let uploadedKey = null;
  try {
    const userId = req.user.id;

    if (!req.file) {
      return res
        .status(400)
        .json({ success: false, message: "No file uploaded" });
    }

    const filename = `${userId}/${Date.now()}-${safeName(
      req.file.originalname
    )}`;

    // Upload ke Supabase Storage (retry 3x)
    let uploadError = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(filename, req.file.buffer, {
            contentType: req.file.mimetype,
            upsert: true,
          });
        if (!error) {
          uploadError = null;
          uploadedKey = filename;
          break;
        }
        uploadError = error;
      } catch (err) {
        uploadError = err;
      }
      console.warn(`⚠️ Upload percobaan ${attempt} gagal:`, uploadError?.message);
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (uploadError) throw uploadError;

    const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(filename);
    if (!pub?.publicUrl) {
      throw new Error("Gagal mendapatkan public URL dari Supabase");
    }

    // Hitung bounds (GeoTIFF)
    const { buffer, byteOffset, byteLength } = req.file.buffer;
    const arrayBuffer = buffer.slice(byteOffset, byteOffset + byteLength);

    let bounds = null;
    try {
      const tiff = await fromArrayBuffer(arrayBuffer);
      bounds = boundsFromImage(await tiff.getImage());
    } catch (err) {
      console.warn("⚠️ Gagal membaca GeoTIFF:", err.message);
    }

    if (!bounds) {
      await removeFromStorage(filename);
      return res.status(422).json({
        success: false,
        message:
          "File bukan GeoTIFF yang valid / tidak punya informasi koordinat (georeference).",
      });
    }

    const raster = await Raster.create({
      filename,
      url: pub.publicUrl,
      mimeType: req.file.mimetype,
      size: req.file.size,
      userId,
      isGuest: false,
      doneAnalyze: false,
      bounds,
    });

    await removeOldRasters(userId, raster._id);

    res.status(200).json({
      success: true,
      message: "Raster uploaded and replaced successfully",
      data: raster,
    });
  } catch (error) {
    if (uploadedKey) await removeFromStorage(uploadedKey);
    console.error("❌ Error uploading raster:", error);
    res.status(500).json({
      success: false,
      message: "Error uploading raster",
      error: error.message,
    });
  }
});

export default Routes;
