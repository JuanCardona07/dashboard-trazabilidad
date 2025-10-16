require("dotenv").config();
const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const ipFilter = require("./middleware/ipFilter");
const { loginLimiter, registerLimiter, resetLimiter } = require("./middleware/rateLimitAuth");

const app = express();

if (process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}

// Middleware
app.use(helmet());
app.use(cookieParser());
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  })
);
app.use(morgan("dev"));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(ipFilter);

app.use("/api/auth", loginLimiter, registerLimiter, require("./routes/auth"));

app.use("/api/projects", require("./routes/projects"));
app.use("/api/requirements", require("./routes/requirements"));
app.use("/api/tests", require("./routes/tests"));
app.use("/api/traceability", require("./routes/traceability"));
app.use("/api/metrics", require("./routes/metrics"));
app.use("/api/reports", require("./routes/reports"));
app.use("/api/activity", require("./routes/activity"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/project-members", require("./routes/projectMembers"));
app.use("/api/bulk", require("./routes/importExport"));
app.use("/api/events", require("./routes/events"));

app.get("/", (_req, res) => {
  res.json({
    message: "🚀 Dashboard Trazabilidad API",
    status: "Running",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
    endpoints: { auth: "/api/auth", health: "/health" },
  });
});

app.get("/health", (_req, res) => {
  res.json({
    status: "OK",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.use((err, _req, res, _next) => {
  console.error("❌ Error:", err.stack);
  res.status(500).json({
    error: "Error interno del servidor",
    message:
      process.env.NODE_ENV === "development" ? err.message : "Algo salió mal",
  });
});

app.use("*", (req, res) => {
  res.status(404).json({ error: "Ruta no encontrada", path: req.originalUrl });
});

module.exports = app;
