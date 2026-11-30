const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");
const governorates = require("../data/governorates");

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(/^[+0-9\\s-]{7,18}$/),
  password: z.string().min(8).max(100),
  role: z.enum(["PASSENGER", "DRIVER"]).default("PASSENGER"),
  governorate: z.string().optional(),
  motorcycleType: z.string().trim().max(80).optional(),
  plateNumber: z.string().trim().max(40).optional()
});

router.post("/register", async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    if (await db.user.findUnique({ where: { phone: data.phone } })) {
      return res.status(409).json({ error: "PHONE_ALREADY_REGISTERED" });
    }
    if (data.role === "DRIVER") {
      if (!governorates.includes(data.governorate) || !data.motorcycleType || !data.plateNumber) {
        return res.status(400).json({ error: "DRIVER_DETAILS_REQUIRED" });
      }
    }
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await db.user.create({
      data: {
        name: data.name, phone: data.phone, passwordHash, role: data.role,
        ...(data.role === "DRIVER" ? {
          driver: { create: {
            governorate: data.governorate,
            motorcycleType: data.motorcycleType,
            plateNumber: data.plateNumber
          }}
        } : {})
      },
      select: { id: true, name: true, phone: true, role: true }
    });
    res.status(201).json({ message: "REGISTERED", user, driverApproval: data.role === "DRIVER" ? "PENDING" : undefined });
  } catch (e) { next(e); }
});

router.post("/login", async (req, res, next) => {
  try {
    const data = z.object({ phone: z.string(), password: z.string() }).parse(req.body);
    const user = await db.user.findUnique({ where: { phone: data.phone } });
    if (!user || !user.active || !(await bcrypt.compare(data.password, user.passwordHash))) {
      return res.status(401).json({ error: "INVALID_CREDENTIALS" });
    }
    const token = jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, user: { id: user.id, name: user.name, phone: user.phone, role: user.role } });
  } catch (e) { next(e); }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await db.user.findUnique({
      where: { id: req.user.sub },
      select: { id: true, name: true, phone: true, role: true, active: true, driver: true }
    });
    if (!user) return res.status(404).json({ error: "USER_NOT_FOUND" });
    res.json({ user });
  } catch (e) { next(e); }
});
module.exports = router;
