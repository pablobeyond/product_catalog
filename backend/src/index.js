const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const { env } = require("./config");
const { query } = require("./db");
const { devIdentity } = require("./middleware/devIdentity");
const { plansRouter } = require("./routes/plans");
const { workflowRouter } = require("./routes/workflow");
const { exportRouter } = require("./routes/export");
const { asyncHandler } = require("./http");

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));

// Temporary identity for development (until AUTH-* tasks are done)
app.use(devIdentity);

app.get(
  "/health",
  asyncHandler(async (_req, res) => {
    await query("SELECT 1 as ok");
    res.json({ ok: true });
  })
);

app.use("/api/products/plans", plansRouter);
app.use("/api/workflow", workflowRouter);
app.use("/api/export", exportRouter);

// Basic error handler
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.statusCode || 500;
  res.status(status).json({
    error: err.message || "Internal Server Error",
  });
});

app.listen(env.APP_PORT, () => {
  // Intentionally minimal log line; configure structured logging later.
  console.log(`API listening on port ${env.APP_PORT}`);
});

