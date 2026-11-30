const router = require("express").Router();
const { z } = require("zod");
const db = require("../db");
const { requireAuth, allowRoles } = require("../middleware/auth");

router.patch("/availability", requireAuth, allowRoles("DRIVER"), async (req, res, next) => {
  try {
    const { available } = z.object({ available: z.boolean() }).parse(req.body);
    const driver = await db.driver.findUnique({ where: { userId: req.user.sub } });
    if (!driver || driver.status !== "APPROVED") return res.status(403).json({ error: "DRIVER_NOT_APPROVED" });
    const updated = await db.driver.update({ where: { userId: req.user.sub }, data: { available } });
    res.json({ driver: updated });
  } catch (e) { next(e); }
});
module.exports = router;
