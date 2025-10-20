// controllers/authController.js

const jwt = require("jsonwebtoken");
const Joi = require("joi");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { sendMail } = require("../utils/email");
const prisma = require("../prismaClient");

const dns = require("dns").promises;

// -----------------------------
// Config / Schemas
// -----------------------------
const registerSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
  firstName: Joi.string().allow("", null),
  lastName: Joi.string().allow("", null),
  role: Joi.string().valid("ADMIN", "QA", "DEVELOPER").default("DEVELOPER"),
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
});

const requestResetSchema = Joi.object({
  email: Joi.string().email().required(),
});

const resetSchema = Joi.object({
  uid: Joi.string().required(),
  token: Joi.string().required(),
  newPassword: Joi.string().min(8).required(),
});

// -----------------------------
// Token helpers
// -----------------------------
const generateToken = (userId, email, role) => {
  return jwt.sign({ sub: userId, email, role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "24h",
  });
};

async function createToken(userId, type, minutes = 60) {
  const raw = crypto.randomBytes(32).toString("hex");
  const rounds = parseInt(process.env.BCRYPT_ROUNDS || "10", 10);
  const tokenHash = await bcrypt.hash(raw, rounds);
  const expiresAt = new Date(Date.now() + minutes * 60 * 1000);

  await prisma.token.deleteMany({
    where: { userId, type, expiresAt: { lt: new Date() } },
  });

  await prisma.token.create({
    data: { userId, type, tokenHash, expiresAt },
  });
  return raw;
}

async function consumeToken(userId, type, raw) {
  const list = await prisma.token.findMany({
    where: { userId, type, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  for (const t of list) {
    const ok = await bcrypt.compare(raw, t.tokenHash);
    if (ok) {
      await prisma.token.delete({ where: { id: t.id } });
      return true;
    }
  }
  return false;
}

async function consumeRefreshAndGetUserId(raw) {
  const list = await prisma.token.findMany({
    where: { type: "REFRESH", expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  for (const t of list) {
    const ok = await bcrypt.compare(raw, t.tokenHash);
    if (ok) {
      const userId = t.userId;
      await prisma.token.delete({ where: { id: t.id } });
      return userId;
    }
  }
  return null;
}

function appBaseUrl() {
  return (
    process.env.FRONTEND_URL || `http://localhost:${process.env.PORT || 5000}`
  );
}

// -----------------------------
// Email suggestion helper (lightweight replacement para mailcheck)
// -----------------------------
const COMMON_DOMAINS = [
  "gmail.com",
  "hotmail.com",
  "yahoo.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "proton.me",
  "edu.co",
  "hotmail.co",
  "yahoo.com.co",
  "gmail.com.co",
  "hotmail.com.co",
];

const COMMON_TLDS = ["com", "net", "org", "co", "es", "io", "dev", "me", "app"];

/** Distancia de Levenshtein (iterativa, O(n*m)) */
function levenshtein(a = "", b = "") {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;

  const v0 = new Array(bl + 1);
  const v1 = new Array(bl + 1);

  for (let j = 0; j <= bl; j++) v0[j] = j;

  for (let i = 0; i < al; i++) {
    v1[0] = i + 1;
    for (let j = 0; j < bl; j++) {
      const cost = a[i] === b[j] ? 0 : 1;
      v1[j + 1] = Math.min(v1[j] + 1, v0[j + 1] + 1, v0[j] + cost);
    }
    for (let j = 0; j <= bl; j++) v0[j] = v1[j];
  }
  return v1[bl];
}

/**
 * Devuelve una sugerencia de email (ej: 'juan@gmail.com') o null
 * Basado en coincidencia con dominios comunes y corrección de TLD.
 */
async function getMailSuggestion(email) {
  try {
    if (!email || typeof email !== "string") return null;
    const at = email.indexOf("@");
    if (at === -1) return null;

    const local = email.slice(0, at);
    const domain = email.slice(at + 1).toLowerCase();

    // comparar con dominios comunes
    let best = { candidate: null, dist: Infinity };
    for (const d of COMMON_DOMAINS) {
      const dist = levenshtein(domain, d);
      if (dist < best.dist) best = { candidate: d, dist };
    }

    if (best.candidate && best.dist > 0 && best.dist <= 2) {
      return `${local}@${best.candidate}`;
    }

    // intentar solo corrección de tld
    const lastDot = domain.lastIndexOf(".");
    if (lastDot !== -1) {
      const namePart = domain.slice(0, lastDot);
      const tldPart = domain.slice(lastDot + 1);
      let bestTld = { tld: null, dist: Infinity };
      for (const t of COMMON_TLDS) {
        const d = levenshtein(tldPart, t);
        if (d < bestTld.dist) bestTld = { tld: t, dist: d };
      }
      if (bestTld.tld && bestTld.dist > 0 && bestTld.dist <= 1) {
        return `${local}@${namePart}.${bestTld.tld}`;
      }
    }

    return null;
  } catch (e) {
    return null;
  }
}

// -----------------------------
// DNS check for domain (MX / A / AAAA fallback)
// -----------------------------
async function extractDomainFromEmail(email) {
  if (!email || typeof email !== "string") return null;
  const idx = email.lastIndexOf("@");
  if (idx === -1) return null;
  return email.slice(idx + 1).toLowerCase();
}

async function domainHasMailExchange(domain) {
  if (!domain) return false;
  try {
    const mx = await dns.resolveMx(domain);
    if (mx && mx.length > 0) return true;
  } catch (e) {
    /* ignore */
  }

  try {
    const a = await dns.resolve(domain);
    if (a && a.length > 0) return true;
  } catch (e) {
    /* ignore */
  }

  try {
    const a6 = await dns.resolve6(domain);
    if (a6 && a6.length > 0) return true;
  } catch (e) {
    /* ignore */
  }

  return false;
}

// -----------------------------
// Controllers
// -----------------------------
const register = async (req, res) => {
  try {
    const { error, value } = registerSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "Datos inválidos",
        errors: error.details.map((d) => d.message),
      });
    }

    const { email, password, firstName, lastName, role } = value;

    // sugerencia de typo en email
    const suggestion = await getMailSuggestion(email);
    if (suggestion && suggestion.toLowerCase() !== email.toLowerCase()) {
      // Opcional: cambiar esto para solo advertir en vez de bloquear
      return res.status(400).json({
        success: false,
        message:
          "¿Quizás quisiste decir otro correo? Confirma la dirección antes de continuar.",
        suggestion,
      });
    }

    // validar dominio mediante DNS (MX/A/AAAA)
    const domain = await extractDomainFromEmail(email);
    if (!domain) {
      return res
        .status(400)
        .json({ success: false, message: "Email inválido: dominio no encontrado" });
    }

    const domainOk = await domainHasMailExchange(domain);
    if (!domainOk) {
      return res.status(400).json({
        success: false,
        message:
          "El dominio del email no parece válido (no tiene registros MX/A/AAAA). Revisa que esté bien escrito.",
      });
    }

    // verificar si el usuario ya existe
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res
        .status(409)
        .json({ success: false, message: "El email ya está registrado" });
    }

    const rounds = parseInt(process.env.BCRYPT_ROUNDS || "12", 10);
    const hashedPassword = await bcrypt.hash(password, rounds);

    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        firstName: firstName || null,
        lastName: lastName || null,
        role: role || "DEVELOPER",
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
        emailVerifiedAt: true,
      },
    });

    const accessToken = generateToken(user.id, user.email, user.role);

    const refreshRaw = await createToken(user.id, "REFRESH", 60 * 24 * 30);
    res.cookie("refreshToken", refreshRaw, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 1000 * 60 * 60 * 24 * 30,
      path: "/",
    });

    res.status(201).json({
      success: true,
      message: "Usuario registrado exitosamente",
      data: { user, accessToken },
    });
  } catch (error) {
    console.error("Error en registro:", error);
    res
      .status(500)
      .json({ success: false, message: "Error interno del servidor" });
  }
};

const login = async (req, res) => {
  try {
    const { error, value } = loginSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "Datos inválidos",
        errors: error.details.map((d) => d.message),
      });
    }

    const { email, password } = value;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "Credenciales inválidas" });
    }

    if (!user.isActive) {
      return res
        .status(403)
        .json({ success: false, message: "Usuario desactivado" });
    }

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      return res
        .status(401)
        .json({ success: false, message: "Credenciales inválidas" });
    }

    const accessToken = generateToken(user.id, user.email, user.role);

    const refreshRaw = await createToken(user.id, "REFRESH", 60 * 24 * 30);
    res.cookie("refreshToken", refreshRaw, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 1000 * 60 * 60 * 24 * 30,
      path: "/",
    });

    const userData = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      createdAt: user.createdAt,
      emailVerifiedAt: user.emailVerifiedAt || null,
    };

    res.json({
      success: true,
      message: "Login exitoso",
      data: { user: userData, accessToken },
    });
  } catch (error) {
    console.error("Error en login:", error);
    res
      .status(500)
      .json({ success: false, message: "Error interno del servidor" });
  }
};

const getProfile = async (req, res) => {
  try {
    const userId = req.user.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "Usuario no encontrado" });
    }

    res.json({ success: true, data: { user } });
  } catch (error) {
    console.error("Error obteniendo perfil:", error);
    res
      .status(500)
      .json({ success: false, message: "Error interno del servidor" });
  }
};

const logout = async (req, res) => {
  try {
    res.clearCookie("refreshToken", {
      path: "/",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
    });
    res.json({ success: true, message: "Sesión cerrada exitosamente" });
  } catch (error) {
    console.error("Error en logout:", error);
    res
      .status(500)
      .json({ success: false, message: "Error interno del servidor" });
  }
};

const refresh = async (req, res) => {
  try {
    const refreshRaw = req.cookies?.refreshToken || req.body?.refreshToken;
    if (!refreshRaw) {
      return res
        .status(401)
        .json({ success: false, message: "Refresh token requerido" });
    }

    const userId = await consumeRefreshAndGetUserId(refreshRaw);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: "Refresh token inválido o expirado" });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      return res
        .status(403)
        .json({ success: false, message: "Usuario no válido" });
    }

    const newAccessToken = generateToken(user.id, user.email, user.role);

    const newRefreshRaw = await createToken(user.id, "REFRESH", 60 * 24 * 30);
    res.cookie("refreshToken", newRefreshRaw, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 1000 * 60 * 60 * 24 * 30,
      path: "/",
    });

    return res.json({ success: true, data: { accessToken: newAccessToken } });
  } catch (e) {
    console.error("refresh error:", e);
    return res
      .status(500)
      .json({ success: false, message: "No se pudo refrescar token" });
  }
};

const sendVerification = async (req, res) => {
  try {
    const me = await prisma.user.findUnique({ where: { id: req.user.userId } });
    if (!me)
      return res
        .status(404)
        .json({ success: false, message: "Usuario no encontrado" });

    if (me.emailVerifiedAt) {
      return res.json({
        success: true,
        message: "Email ya verificado",
      });
    }

    const raw = await createToken(me.id, "EMAIL_VERIFY", 60 * 24);
    const base = appBaseUrl();
    const url = `${base}/verify-email?token=${raw}&uid=${me.id}`;

    await sendMail({
      to: me.email,
      subject: "Verifica tu correo - Dashboard de Trazabilidad",
      html: `<p>Hola ${me.firstName || "usuario"},</p>
             <p>Por favor verifica tu correo haciendo clic en el enlace:</p>
             <p><a href="${url}" style="color: #0066cc;">Verificar correo</a></p>
             <p style="color: #999; font-size: 12px;">Este enlace expira en 24 horas.</p>`,
    });

    const dev = process.env.NODE_ENV !== "production" ? { devToken: raw } : {};
    res.json({
      success: true,
      message: "Correo de verificación enviado",
      ...dev,
    });
  } catch (e) {
    console.error("sendVerification error:", e);
    res
      .status(500)
      .json({ success: false, message: "No se pudo enviar verificación" });
  }
};

const verifyEmail = async (req, res) => {
  try {
    const { uid, token } = req.query;
    if (!uid || !token) {
      return res
        .status(400)
        .json({ success: false, message: "Datos inválidos" });
    }

    const ok = await consumeToken(uid, "EMAIL_VERIFY", token);
    if (!ok) {
      return res
        .status(400)
        .json({ success: false, message: "Token inválido o expirado" });
    }

    await prisma.user.update({
      where: { id: uid },
      data: { emailVerifiedAt: new Date() },
    });

    res.json({ success: true, message: "Email verificado exitosamente" });
  } catch (e) {
    console.error("verifyEmail error:", e);
    res
      .status(500)
      .json({ success: false, message: "No se pudo verificar email" });
  }
};

const requestPasswordReset = async (req, res) => {
  try {
    const { error, value } = requestResetSchema.validate(req.body);
    if (error) {
      return res
        .status(400)
        .json({ success: false, message: "Email inválido" });
    }

    const { email } = value;
    const user = await prisma.user.findUnique({ where: { email } });

    if (user) {
      const raw = await createToken(user.id, "PASSWORD_RESET", 60);
      const base = appBaseUrl();
      const url = `${base}/reset-password?token=${raw}&uid=${user.id}`;

      let mailSent = true;
      try {
        await sendMail({
          to: user.email,
          subject: "Recuperación de contraseña - Dashboard de Trazabilidad",
          html: `<p>Solicitaste restablecer tu contraseña.</p>
                 <p>Haz clic en el enlace para continuar:</p>
                 <p><a href="${url}" style="color: #0066cc;">Restablecer contraseña</a></p>
                 <p style="color: #999; font-size: 12px;">Este enlace expira en 1 hora.</p>
                 <p style="color: #999; font-size: 12px;">Si no solicitaste esto, ignora este mensaje.</p>`,
        });
      } catch (e) {
        mailSent = false;
        console.warn("No se pudo enviar el email de reset:", e?.message || e);
      }

      if (process.env.NODE_ENV !== "production") {
        return res.json({
          success: true,
          message: "Email de reset enviado",
          devToken: raw,
          devUrl: url,
          mail: mailSent ? "sent" : "not_sent",
        });
      }
    }

    return res.json({
      success: true,
      message: "Si el email existe, se envió un enlace de recuperación",
    });
  } catch (e) {
    console.error("requestPasswordReset error:", e);
    return res.status(500).json({
      success: false,
      message: "No se pudo procesar la solicitud",
    });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { error, value } = resetSchema.validate(req.body);
    if (error)
      return res
        .status(400)
        .json({ success: false, message: "Datos inválidos" });

    const ok = await consumeToken(value.uid, "PASSWORD_RESET", value.token);
    if (!ok) {
      return res
        .status(400)
        .json({ success: false, message: "Token inválido o expirado" });
    }

    const rounds = parseInt(process.env.BCRYPT_ROUNDS || "12", 10);
    const hashed = await bcrypt.hash(value.newPassword, rounds);
    await prisma.user.update({
      where: { id: value.uid },
      data: { password: hashed },
    });

    res.json({ success: true, message: "Contraseña actualizada exitosamente" });
  } catch (e) {
    console.error("resetPassword error:", e);
    res
      .status(500)
      .json({ success: false, message: "No se pudo restablecer contraseña" });
  }
};

module.exports = {
  register,
  login,
  getProfile,
  logout,
  refresh,
  sendVerification,
  verifyEmail,
  requestPasswordReset,
  resetPassword,
};
