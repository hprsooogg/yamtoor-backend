const router = require("express").Router();
const { z } = require("zod");
const db = require("../db");
const { requireAuth, allowRoles } = require("../middleware/auth");
router.use(requireAuth, allowRoles("ADMIN"));

router.get("/summary", async (req, res, next) => {
  try {
    const [rides, drivers, pendingDrivers, requestedRides] = await Promise.all([
      db.ride.count(), db.driver.count(), db.driver.count({ where: { status: "PENDING" } }),
      db.ride.count({ where: { status: "REQUESTED" } })
    ]);
    res.json({ rides, drivers, pendingDrivers, requestedRides, currency: "YER" });
  } catch (e) { next(e); }
});

router.get("/drivers", async (req, res, next) => {
  try {
    const drivers = await db.driver.findMany({ include: { user: { select: { name: true, phone: true } } }, orderBy: { createdAt: "desc" } });
    res.json({ drivers });
  } catch (e) { next(e); }
});

router.patch("/drivers/:id/status", async (req, res, next) => {
  try {
    const { status } = z.object({ status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]) }).parse(req.body);
    const driver = await db.driver.update({ where: { id: req.params.id }, data: { status, available: false } });
    res.json({ driver });
  } catch (e) { next(e); }
});

router.get("/fare-rules", async (req, res, next) => {
  try { res.json({ rules: await db.fareRule.findMany({ orderBy: { governorate: "asc" } }) }); }
  catch (e) { next(e); }
});

router.put("/fare-rules/:governorate", async (req, res, next) => {
  try {
    const data = z.object({
      baseFareYer: z.number().int().min(0).max(100000),
      perKmFareYer: z.number().int().min(0).max(100000),
      minimumFareYer: z.number().int().min(0).max(100000)
    }).parse(req.body);
    const rule = await db.fareRule.upsert({
      where: { governorate: req.params.governorate },
      create: { governorate: req.params.governorate, ...data },
      update: data
    });
    res.json({ rule });
  } catch (e) { next(e); }
});

router.put("/commission", async (req, res, next) => {
  try {
    const { percent } = z.object({ percent: z.number().min(0).max(100) }).parse(req.body);
    const setting = await db.appSetting.upsert({
      where: { key: "commission_percent" },
      create: { key: "commission_percent", value: String(percent) },
      update: { value: String(percent) }
    });
    res.json({ commissionPercent: Number(setting.value) });
  } catch (e) { next(e); }
});
module.exports = router;
