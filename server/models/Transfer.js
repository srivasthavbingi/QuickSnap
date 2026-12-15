const mongoose = require("mongoose");

const fileItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    path: { type: String, required: true },
    mimeType: { type: String, default: "application/octet-stream" },
    size: { type: Number, default: 0 },
  },
  { _id: false }
);

const transferSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ["file", "text"], required: true },
    files: { type: [fileItemSchema], default: [] },
    content: { type: String, default: "" },
    size: { type: Number, default: 0 },
    expiresAt: {
      type: Date,
      required: true,
      // Mongo auto-deletes the doc exactly when expiresAt passes
      // (expireAfterSeconds: 0 = delete AT expiresAt, not before).
      // This is the safety net so expiry is exactly 24h even if the
      // in-process purge timer misses a cycle (sleep/restart/multi-instance).
      index: { expires: 0 },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Transfer", transferSchema);
