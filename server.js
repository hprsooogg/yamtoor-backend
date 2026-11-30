require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { Server } = require("socket.io");
const db = require("./db");
const authRoutes = require("./routes/auth");
const rideRoutes = require("./routes/rides");
const driverRoutes = require("./routes/driver");
const adminRoutes = require("./routes/admin");
const { requireAuth } = require("./middleware/auth");
const { notFound, errorHandler } = require("./middleware/errors");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be set and at least 32 characters long");
}
const app = express();
const server = http.createServer(app);
const origins = (process.env.CLIENT_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
const io = new Server(server, { cors: { origin: origins.length ? origins : false, methods: ["GET", "POST", "PATCH"] } });
app.set("io", io);
app.use(helmet());
app.use(cors({ origin: origins.length ? origins : false }));
app.use(express.json({ limit: "100kb" }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 200, standardHeaders: "draft-8", legacyHeaders: false }));
app.get("/health", (req, res) => res.json({ ok: true, service: "yamtoor-api", currency: "YER" }));
app.use("/api/auth", authRoutes);
app.use("/api/rides", rideRoutes);
app.use("/api/driver", driverRoutes);
app.use("/api/admin", adminRoutes);

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("AUTH_REQUIRED"));
    const jwt = require("jsonwebtoken");
    const user = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = user;
    next();
  } catch { next(new Error("INVALID_TOKEN")); }
});
io.on("connection", async socket => {
  socket.join(`user:${socket.user.sub}`);
  if (socket.user.role === "DRIVER") {
    const driver = await db.driver.findUnique({ where: { userId: socket.user.sub } });
    if (driver?.status === "APPROVED") socket.join(`drivers:${driver.governorate}`);
  }
});
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.PORT || 4000);
server.listen(port, () => console.log(`Yamtoor API listening on ${port}`));
process.on("SIGTERM", async () => { await db.$disconnect(); server.close(); });
