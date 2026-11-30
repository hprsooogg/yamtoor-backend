require("dotenv").config();
const bcrypt = require("bcryptjs");
const db = require("../src/db");
const governorates = require("../src/data/governorates");

async function main() {
  for (const governorate of governorates) {
    await db.fareRule.upsert({
      where: { governorate },
      create: { governorate, baseFareYer: 500, perKmFareYer: 200, minimumFareYer: 500 },
      update: {}
    });
  }
  const phone = process.env.ADMIN_PHONE;
  const password = process.env.ADMIN_PASSWORD;
  if (!phone || !password || password.length < 12) {
    throw new Error("Set ADMIN_PHONE and ADMIN_PASSWORD (at least 12 characters) in .env before seeding.");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await db.user.upsert({
    where: { phone },
    create: { name: "Yamtoor Admin", phone, passwordHash, role: "ADMIN" },
    update: { passwordHash, role: "ADMIN", active: true }
  });
  console.log("Seed complete: fare rules and admin account created.");
}
main().catch(e => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
