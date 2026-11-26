import express from "express";
import { body, check, validationResult } from "express-validator";
import bcrypt from "bcrypt";
import User from "../Models/Users.js"; // pastikan path sesuai modelmu
import jwt from "jsonwebtoken";
import { authMiddleware } from "../Middleware/authMiddleware.js";

const router = express.Router();

// REGISTER USER --> http://localhost:8080/api/users/register ---> METHOD POST
router.post(
  "/register",
  [
    body("username").custom(async (value) => {
      const duplikat = await User.findOne({ username: value });
      if (duplikat) {
        throw new Error(
          "Username tersebut sudah ada yang pakai yaa.. coba yang lain hehe"
        );
      }
      return true;
    }),
    check("email", "Email tidak valid").isEmail(),
    body("password")
      .isLength({ min: 6 })
      .withMessage("Password minimal 6 karakter"),
  ],
  async (req, res) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        status: "error",
        message: "Validasi gagal",
        errors: errors.array().map((err) => ({
          field: err.path,
          message: err.msg,
        })),
      });
    }

    try {
      const { username, password, email } = req.body ?? {};
      const hashedPassword = await bcrypt.hash(password, 10);

      const user = await User.create({
        username,
        password: hashedPassword,
        email,
      });

      // generate JWT
      const token = jwt.sign(
        { id: user._id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || "1h" }
      );

      return res.status(201).json({
        success: true,
        status: "success",
        message: "Akun berhasil dibuat",
        data: {
          user: {
            id: user._id,
            username: user.username,
            email: user.email,
          },
          token,
        },
      });
    } catch (error) {
      console.error("Register error:", error);
      return res.status(500).json({
        success: false,
        status: "error",
        message: "Terjadi kesalahan pada server",
      });
    }
  }
);

// LOGIN
router.post("/login", async (req, res) => {
  const { username, password } = req.body ?? {};
  try {
    const user = await User.findOne({ username });
    if (!user)
      return res
        .status(400)
        .json({ success: false, message: "Username tidak ditemukan" });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch)
      return res
        .status(400)
        .json({ success: false, message: "Password salah" });

    const token = jwt.sign(
      { id: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "1h" }
    );

    res.json({
      success: true,
      message: "Login berhasil",
      data: {
        user: {
          id: user._id,
          username: user.username,
          email: user.email,
        },
      },

      token,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// route test untuk cek login user
router.get("/me", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id); // kalau pakai mongoose
    // const user = await prisma.user.findUnique({ where: { id: req.user.id } });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    res.json({ success: true, user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
