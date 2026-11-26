import jwt from "jsonwebtoken";

// Middleware JWT --> untuk hanya user yang login atau punya token yang boleh akses

export const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    console.log("❌ Token tidak ada");
    return res.status(401).json({ success: false, message: "Token tidak ada" });
  }

  const token = authHeader.split(" ")[1]; // ambil setelah "Bearer "

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // simpan payload ke req.user

    next();
  } catch (err) {
    console.log("❌ Token tidak valid:", err.message);
    return res
      .status(401)
      .json({ success: false, message: "Token tidak valid" });
  }
};

// Optional Auth Middleware
export const optionalAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    // Tidak ada token → guest
    req.user = null;
    console.log("👤 User sebagai guest (tidak login)");
    return next();
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;

    next();
  } catch (err) {
    // Token invalid → tetap guest tapi log error
    req.user = null;
    console.log("⚠️ Token invalid, treat as guest:", err.message);
    next();
  }
};
