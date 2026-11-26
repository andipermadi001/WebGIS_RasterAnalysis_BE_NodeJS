import "../config.js";
import mongoose from "mongoose";

// Cache koneksi di globalThis supaya instance serverless yang sama
// tidak membuat koneksi baru di setiap request.
const cache = (globalThis.__mongoose ??= { conn: null, promise: null });

const connectDB = async () => {
  if (cache.conn) return cache.conn;

  const url = process.env.MONGO_URL;
  if (!url) throw new Error("MONGO_URL belum di-set");

  if (!cache.promise) {
    cache.promise = mongoose.connect(url, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 10000,
    });
  }

  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null; // supaya request berikutnya mencoba lagi
    throw err;
  }
  return cache.conn;
};

export default connectDB;
