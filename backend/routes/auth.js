const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../middleware/auth");
const {
  register,
  login,
  getProfile,
  logout,
  sendVerification,
  verifyEmail,
  requestPasswordReset,
  resetPassword,
  refresh,
} = require("../controllers/authController");

// Fallback para rate limiters opcionales
const noop = (_req, _res, next) => next();
let rl = {};
try {
  rl = require("../middleware/rateLimitAuth");
} catch {
  console.warn(
    "Rate limiter no encontrado. Implementa ../middleware/rateLimitAuth.js para producción"
  );
}

const loginLimiter = rl.loginLimiter || noop;
const registerLimiter = rl.registerLimiter || noop;
const resetLimiter = rl.resetLimiter || noop;

/**
 * @route POST /api/auth/register
 * @desc Registra un nuevo usuario
 * @access Public
 * @body { email, password, firstName?, lastName?, role? }
 */
router.post("/register", registerLimiter, register);

/**
 * @route POST /api/auth/login
 * @desc Inicia sesión con email y contraseña
 * @access Public
 * @body { email, password }
 */
router.post("/login", loginLimiter, login);

/**
 * @route POST /api/auth/refresh
 * @desc Refresca el access token usando refresh token
 * @access Public
 * @body { refreshToken? } o cookie refreshToken
 */
router.post("/refresh", refresh);

/**
 * @route POST /api/auth/request-reset
 * @desc Solicita un enlace para restablecer contraseña
 * @access Public
 * @body { email }
 */
router.post("/request-reset", resetLimiter, requestPasswordReset);

/**
 * @route POST /api/auth/reset-password
 * @desc Restablece la contraseña con token válido
 * @access Public
 * @body { uid, token, newPassword }
 */
router.post("/reset-password", resetPassword);

/**
 * @route GET /api/auth/verify-email
 * @desc Verifica el email del usuario (callback de enlace)
 * @access Public
 * @query { uid, token }
 */
router.get("/verify-email", verifyEmail);

/**
 * @route GET /api/auth/profile
 * @desc Obtiene el perfil del usuario autenticado
 * @access Private
 */
router.get("/profile", authenticateToken, getProfile);

/**
 * @route POST /api/auth/send-verification
 * @desc Envía un email de verificación al usuario
 * @access Private
 */
router.post("/send-verification", authenticateToken, sendVerification);

/**
 * @route POST /api/auth/logout
 * @desc Cierra la sesión del usuario
 * @access Private
 */
router.post("/logout", authenticateToken, logout);

/**
 * @route GET /api/auth/logout
 * @desc Cierra la sesión del usuario (compatibilidad GET)
 * @access Private
 */
router.get("/logout", authenticateToken, logout);

/**
 * @route GET /api/auth/verify
 * @desc Verifica que el token actual sea válido
 * @access Private
 */
router.get("/verify", authenticateToken, (req, res) => {
  res.json({
    success: true,
    message: "Token válido",
    data: { user: req.user },
  });
});

module.exports = router;
