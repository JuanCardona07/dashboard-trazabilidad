const jwt = require("jsonwebtoken");
const Joi = require("joi");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { sendMail } = require("../utils/email");
const prisma = require("../prismaClient");

// Schemas de validación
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
    data: { userId, type, tokenHash, expiresAt }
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
        message: "Email ya verificado"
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
