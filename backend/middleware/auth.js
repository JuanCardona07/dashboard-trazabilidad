const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");

const prisma = globalThis._prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") globalThis._prisma = prisma;

if (!process.env.JWT_SECRET) {
  console.error("Falta JWT_SECRET en variables de entorno");
}

function extractToken(req) {
  const auth = req.headers.authorization || "";
  const parts = auth.split(" ");
  return parts.length === 2 && /^Bearer$/i.test(parts[0]) ? parts[1] : null;
}

const handleJwtErrorResponse = (res, err) => {
  if (err && err.name === "TokenExpiredError") {
    const expiredAt = err.expiredAt ? err.expiredAt.toISOString() : null;
    if (expiredAt) res.setHeader("X-Token-Expired-At", expiredAt);
    res.setHeader("WWW-Authenticate", `Bearer error="invalid_token", error_description="The access token expired"`);
    return res.status(401).json({
      success: false,
      message: "Token expirado",
      error: "token_expired",
      expiredAt,
    });
  }

  if (err && err.name === "JsonWebTokenError") {
    res.setHeader("WWW-Authenticate", `Bearer error="invalid_token", error_description="The access token is invalid"`);
    return res.status(401).json({ success: false, message: "Token inválido", error: "invalid_token" });
  }

  return res.status(500).json({ success: false, message: "Error interno del servidor" });
};

const authenticateToken = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: "Token de acceso requerido" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.userId || decoded.sub || decoded.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Token inválido (sin userId)" });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: "Token inválido o usuario no encontrado" });
    }

    req.user = { userId: user.id, email: user.email, role: user.role };
    next();
  } catch (error) {
    // Logging conciso
    console.error("Error en la autenticación:", error.name || error.message);

    if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
      return handleJwtErrorResponse(res, error);
    }

    return res.status(500).json({ success: false, message: "Error interno del servidor" });
  }
};

const requireRole = (allowedRoles) => {
  const allowed = new Set(allowedRoles);
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Usuario no autenticado" });
    }
    if (!allowed.has(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "No tienes permisos para realizar esta acción",
        requiredRoles: [...allowed],
        userRole: req.user.role,
      });
    }
    next();
  };
};

const requireAdmin = requireRole(["ADMIN"]);
const requireAdminOrQA = requireRole(["ADMIN", "QA"]);

const optionalAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const userId = decoded.userId || decoded.sub || decoded.id;
        if (userId) {
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, email: true, role: true, isActive: true },
          });
          if (user && user.isActive) {
            req.user = { userId: user.id, email: user.email, role: user.role };
          }
        }
      } catch (err) {
        console.debug("optionalAuth: token no válido o expirado:", err.name || err.message);
      }
    }
    next();
  } catch (err) {
    console.error("optionalAuth error:", err);
    next();
  }
};

module.exports = {
  authenticateToken,
  requireRole,
  requireAdmin,
  requireAdminOrQA,
  optionalAuth,
};
