# Deploy ke Vercel

1. Push proyek ke GitHub (pastikan `.env` TIDAK ikut), lalu Import di vercel.com. Tanpa build command / output directory: Vercel mendeteksi Express dari `index.js`.
2. Isi Environment Variables (lihat `.env.example`) di Settings -> Environment Variables.
3. MongoDB Atlas: Network Access -> izinkan `0.0.0.0/0` (IP Vercel dinamis).
4. Supabase: bucket `rasters` harus **Public**.
5. Ganti semua kunci lama (Mongo, Supabase service role, Cloudinary, JWT_SECRET) karena `.env` lama pernah ikut terkirim.

## Upload raster > 4,5 MB (alur baru)

Vercel menolak request body > 4,5 MB, jadi file dikirim langsung ke Supabase:

```js
const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

// 1. minta signed URL
const r1 = await fetch(`${API}/api/images/upload-raster/sign`, {
  method: "POST", headers: auth, body: JSON.stringify({ filename: file.name }),
});
const { data } = await r1.json();

// 2. upload langsung ke Supabase (pakai anon key di frontend)
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const { error } = await supabase.storage
  .from(data.bucket)
  .uploadToSignedUrl(data.path, data.token, file);
if (error) throw error;

// 3. simpan metadata + bounds
const r3 = await fetch(`${API}/api/images/upload-raster/complete`, {
  method: "POST", headers: auth, body: JSON.stringify({ path: data.path }),
});
const result = await r3.json();
```

Endpoint lama `POST /api/images/upload-raster` (multipart, field `raster`) tetap ada, tapi hanya untuk file <= 4 MB.

## Opsional: rapikan dependensi
`cloudinary`, `multer-storage-cloudinary`, `morgan`, `body-parser`, `cookie-parser`, `express-session`, `method-override` tidak dipakai. Jalankan lokal:
`npm uninstall cloudinary multer-storage-cloudinary morgan body-parser cookie-parser express-session method-override`
lalu commit `package-lock.json` yang baru.

## Lokal
`npm install && npm run dev`
