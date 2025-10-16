const { RateLimiterMemory } = require("rate-limiter-flexible");

function makeLimiter({ points, duration, keyPrefix }) {
  return new RateLimiterMemory({ points, duration, keyPrefix });
}

const loginRL = makeLimiter({
  points: 10,
  duration: 5 * 60,
  keyPrefix: "rl:login",
});
const registerRL = makeLimiter({
  points: 5,
  duration: 10 * 60,
  keyPrefix: "rl:register",
});
const resetRL = makeLimiter({
  points: 8,
  duration: 10 * 60,
  keyPrefix: "rl:reset",
});

async function applyLimiter(limiter, req, res, next) {
  try {
    await limiter.consume(req.ip);
    return next();
  } catch (rlRes) {
    const retrySec = Math.ceil((rlRes?.msBeforeNext || 0) / 1000);

    // Headers estándar / informativos
    res.set("Retry-After", String(retrySec));
    res.set("X-RateLimit-Remaining", "0");
    res.set("X-RateLimit-Policy", "burst");

    return res.status(429).json({
      success: false,
      message: `Demasiados intentos. Intenta nuevamente en ${retrySec}s`,
    });
  }
}

const loginLimiter = (req, res, next) => applyLimiter(loginRL, req, res, next);
const registerLimiter = (req, res, next) =>
  applyLimiter(registerRL, req, res, next);
const resetLimiter = (req, res, next) => applyLimiter(resetRL, req, res, next);

module.exports = {
  loginLimiter,
  registerLimiter,
  resetLimiter,
};
