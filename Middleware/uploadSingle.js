import multer from "multer";

// File disimpan di memory → dilempar ke Supabase.
// Batas 4 MB karena Vercel menolak request body > 4,5 MB.
// File yang lebih besar harus memakai alur signed upload (lihat DEPLOY.md).
const storage = multer.memoryStorage();

// Filter hanya izinkan .tif / .tiff
const fileFilter = (req, file, cb) => {
  const lower = file.originalname.toLowerCase();
  if (
    file.mimetype === "image/tiff" ||
    lower.endsWith(".tif") ||
    lower.endsWith(".tiff")
  ) {
    cb(null, true);
  } else {
    cb(new Error("❌ Only .tif or .tiff files are allowed"), false);
  }
};

// Middleware upload single file (field name: "raster")
export const uploadSingle = multer({
  storage,
  fileFilter,
  limits: { fileSize: 4 * 1024 * 1024 },
}).single("raster");
