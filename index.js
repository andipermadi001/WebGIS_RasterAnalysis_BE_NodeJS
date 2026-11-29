import "./config.js"; // harus paling pertama: memuat .env sebelum modul lain
import express from "express";
import cors from "cors";
import UserRoutes from "./Routes/UserRoutes.js";
import uploadRasterRoutes from "./Routes/UploadRasterRoutes.js"; // huruf besar/kecil harus sama dengan nama file (Linux/Vercel case-sensitive)
import connectDB from "./Utils/db.js";

const app = express();
const isProd = process.env.NODE_ENV === "production";

// CORS: isi CORS_ORIGIN dengan domain frontend (pisahkan koma). Kosong = semua origin.
const origins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
app.use(cors(origins.length ? { origin: origins } : undefined));
app.options("*", cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.send("Image gallery server");
});

// Pastikan database tersambung (pakai cache) sebelum route yang butuh DB
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error("Error konek ke database:", err.message);
    res
      .status(503)
      .json({ success: false, message: "Database tidak tersedia" });
  }
});

app.use("/api/users", UserRoutes);
app.use("/api/images", uploadRasterRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route tidak ditemukan" });
});

app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);

  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      success: false,
      message:
        "File terlalu besar untuk upload langsung. Gunakan alur upload-raster/sign + complete.",
    });
  }

  res.status(err.status || 500).json({
    success: false,
    error: isProd ? "Internal Server Error" : err.message,
    ...(isProd ? {} : { stack: err.stack }),
  });
});

// Di Vercel app diekspor sebagai serverless function; listen hanya untuk lokal.
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 8080;
  app.listen(PORT, () => console.log(`Server is running on PORT ${PORT}`));
}

export default app;
