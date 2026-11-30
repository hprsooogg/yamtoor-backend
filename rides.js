const router = require("express").Router();
const { z } = require("zod");
const db = require("../db");
const { requireAuth, allowRoles } = require("../middleware/auth");
const governorates = require("../data/governorates");

const rideSchema = z.object({
  fromGovernorate: z.string(),
  toGovernorate: z.string(),
  pickup: z.string().trim().min(3).max(200),
  destination: z.string().trim().min(3).max(200),
  serviceType: z.enum(["PASSENGER", "DELIVERY", "PRIVATE"]),
  offeredFareYer: z.number().int().min(100).max(1000000)
});

router.post("/", requireAuth, allowRoles("PASSENGER"), async (req, res, next) => {
  try {
    const data = rideSchema.parse(req.body);
    if (!governorates.includes(data.fromGovernorate) || !governorates.includes(data.toGovernorate)) {
      return res.status(400).json({ error: "GOVERNORATE_NOT_SUPPORTED" });
    }
    const ride = await db.ride.create({ data: { ...data, passengerId: req.user.sub } });
    const io = req.app.get("io");
    io.to(`drivers:${data.fromGovernorate}`).emit("ride:new", {
      id: ride.id, fromGovernorate: ride.fromGovernorate, pickup: ride.pickup,
      destination: ride.destination, serviceType: ride.serviceType,
      offeredFareYer: ride.offeredFareYer
    });
    res.status(201).json({ ride });
  } catch (e) { next(e); }
});

router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    const where = req.user.role === "DRIVER"
      ? { driverId: req.user.sub }
      : { passengerId: req.user.sub };
    const rides = await db.ride.findMany({ where, orderBy: { createdAt: "desc" }, take: 50 });
    res.json({ rides });
  } catch (e) { next(e); }
});

router.get("/available", requireAuth, allowRoles("DRIVER"), async (req, res, next) => {
  try {
    const driver = await db.driver.findUnique({ where: { userId: req.user.sub } });
    if (!driver || driver.status !== "APPROVED" || !driver.available) {
      return res.status(403).json({ error: "DRIVER_NOT_APPROVED_OR_AVAILABLE" });
    }
    const rides = await db.ride.findMany({
      where: { status: "REQUESTED", fromGovernorate: driver.governorate },
      orderBy: { createdAt: "desc" }, take: 30
    });
    res.json({ rides });
  } catch (e) { next(e); }
});

router.post("/:id/accept", requireAuth, allowRoles("DRIVER"), async (req, res, next) => {
  try {
    const driver = await db.driver.findUnique({ where: { userId: req.user.sub } });
    if (!driver || driver.status !== "APPROVED" || !driver.available) {
      return res.status(403).json({ error: "DRIVER_NOT_APPROVED_OR_AVAILABLE" });
    }
    const result = await db.ride.updateMany({
      where: { id: req.params.id, status: "REQUESTED", fromGovernorate: driver.governorate },
      data: { status: "ACCEPTED", driverId: req.user.sub, acceptedAt: new Date() }
    });
    if (!result.count) return res.status(409).json({ error: "RIDE_NO_LONGER_AVAILABLE" });
    const ride = await db.ride.findUnique({ where: { id: req.params.id } });
    req.app.get("io").to(`user:${ride.passengerId}`).emit("ride:updated", ride);
    res.json({ ride });
  } catch (e) { next(e); }
});

router.patch("/:id/status", requireAuth, allowRoles("DRIVER"), async (req, res, next) => {
  try {
    const { status } = z.object({ status: z.enum(["ARRIVED", "IN_PROGRESS", "COMPLETED"]) }).parse(req.body);
    const ride = await db.ride.findFirst({ where: { id: req.params.id, driverId: req.user.sub } });
    if (!ride) return res.status(404).json({ error: "RIDE_NOT_FOUND" });
    const allowed = { ACCEPTED: ["ARRIVED"], ARRIVED: ["IN_PROGRESS"], IN_PROGRESS: ["COMPLETED"] };
    if (!allowed[ride.status]?.includes(status)) return res.status(409).json({ error: "INVALID_STATUS_TRANSITION" });
    const updated = await db.ride.update({
      where: { id: ride.id },
      data: { status, ...(status === "COMPLETED" ? { completedAt: new Date() } : {}) }
    });
    req.app.get("io").to(`user:${ride.passengerId}`).emit("ride:updated", updated);
    res.json({ ride: updated });
  } catch (e) { next(e); }
});
module.exports = router;
