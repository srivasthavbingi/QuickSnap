require("dotenv").config();

const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const mongoose = require("mongoose");

const connectDB = require("./config/db");
const transferRoutes = require("./routes/transfer");
const { errorHandler, notFound } = require("./middleware/errorHandler");

const app = express();
const PORT = process.env.PORT || 5001;
const HOST = "0.0.0.0";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ extended: true, limit: "8mb" }));

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    db: mongoose.connection.readyState === 1 ? "connected" : "connecting",
    maxFileSizeMB: process.env.MAX_FILE_SIZE_MB || 500,
    ttlHours: process.env.TRANSFER_TTL_HOURS || 24,
    time: new Date().toISOString(),
  });
});

app.use("/api/transfer", transferRoutes);

app.use(express.static(path.join(__dirname, "../public")));

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

app.use(notFound);
app.use(errorHandler);

const UPLOAD_DIR = path.join(__dirname, "../uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

setInterval(() => {
  transferRoutes.purgeExpired && transferRoutes.purgeExpired().catch(() => {});
}, 30 * 60 * 1000);

async function connectWithRetry() {
  while (true) {
    try {
      await connectDB();
      console.log("MongoDB connection established. DB features online.");
      await ensureExpiryIndexes();
      // Clean only truly-expired docs on boot (full 24h window respected).
      try {
        const n = await transferRoutes.purgeExpired();
        if (n) console.log(`Boot purge removed ${n} expired transfers`);
      } catch (e) {
        console.error("Boot purge failed:", e.message);
      }
      console.log(
        `Expiry policy: TRANSFER_TTL_HOURS=${process.env.TRANSFER_TTL_HOURS || 24} (transfers live a full 24h)`
      );
      return;
    } catch (err) {
      console.error(`MongoDB connect failed: ${err.message}. Retrying in 10s...`);
      await new Promise((r) => setTimeout(r, 10000));
    }
  }
}

// Guarantee the DB enforces expiry AT expiresAt (24h), never earlier:
// - drops any legacy TTL index on expiresAt with a wrong window (e.g. 3600s = 1h,
//   which is the classic cause of "expires after ~1 hour" bugs)
// - creates the correct TTL index { expiresAt: 1 } expireAfterSeconds: 0
async function ensureExpiryIndexes() {
  try {
    const col = mongoose.connection.db.collection("transfers");
    const idx = await col.indexes();
    for (const i of idx) {
      const keys = i.key || {};
      const isExpiresIdx =
        Object.keys(keys).length === 1 && keys.expiresAt === 1 && i.name !== "_id_";
      if (isExpiresIdx && i.expireAfterSeconds !== undefined && i.expireAfterSeconds !== 0) {
        console.log(
          `Removing legacy expiry index ${i.name} (expireAfterSeconds=${i.expireAfterSeconds}) — it caused early expiry`
        );
        await col.dropIndex(i.name);
      }
    }
    const Transfer = require("./models/Transfer");
    await Transfer.syncIndexes();
    const after = await col.indexes();
    console.log("DB indexes:", after.map((i) => `${i.name}${i.expireAfterSeconds !== undefined ? `(ttl:${i.expireAfterSeconds}s)` : ""}`).join(", "));
  } catch (err) {
    console.error("Index check failed (non-fatal):", err.message);
  }
}

async function start() {
  app.listen(PORT, HOST, () => {
    console.log(`QuickSnap running at http://${HOST}:${PORT}`);
  });

  connectWithRetry();
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
