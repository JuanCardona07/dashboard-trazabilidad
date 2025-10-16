function normalizeIp(ip) {
  if (!ip) return "";
  if (ip.startsWith("::ffff:")) return ip.slice("::ffff:".length);
  if (ip === "::1") return "127.0.0.1";
  return ip;
}

function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    const first = xff.split(",")[0].trim();
    if (first) return normalizeIp(first);
  }

  if (req.ip) return normalizeIp(req.ip);

  return normalizeIp(
    req?.socket?.remoteAddress || req?.connection?.remoteAddress || ""
  );
}

function parseListFromEnv(name) {
  return (process.env[name] || "")
    .split(/[,;\s]+/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

module.exports = function ipFilter(req, res, next) {
  try {
    if (process.env.DISABLE_IP_FILTER === "1") return next();

    const clientIp = getClientIp(req);

    const allowList = new Set(parseListFromEnv("ALLOWLIST_IPS"));
    const blockList = new Set(parseListFromEnv("BLOCKED_IPS"));

    if (allowList.has("*")) return next();

    if (allowList.size > 0 && !allowList.has(clientIp)) {
      return res
        .status(403)
        .json({ success: false, message: "IP no permitida" });
    }

    if (blockList.has(clientIp)) {
      return res.status(403).json({ success: false, message: "IP bloqueada" });
    }

    return next();
  } catch (err) {
    console.error("ipFilter error:", err?.message || err);
    return next();
  }
};
