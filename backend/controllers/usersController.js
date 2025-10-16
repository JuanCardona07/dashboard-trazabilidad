const bcrypt = require("bcryptjs");
const prisma = require("../prisma");
const sanitize = (u) => {
  if (!u) return u;
  const { password, ...rest } = u;
  return rest;
};

exports.list = async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: users.map(sanitize) });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Eroror listando usuarios" });
  }
};

exports.getById = async (req, res) => {
  try {
    const { id } = req.params;
    //Permitir si es el propio usuario o admin
    if (req.user.userId !== id && req.user.role !== "ADMIN") {
      return res
        .status(403)
        .json({ sucess: false, message: "Acceso denegado" });
    }
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user)
      return res
        .status(404)
        .json({ sucess: false, message: "Usuario no encontrado" });
    res.json({ succes: true, data: sanitize(user) });
  } catch {
    res
      .status(500)
      .json({ success: false, message: "Error obteniendo usuario" });
  }
};

exports.create = async (req, res) => {
  try {
    const {
      email,
      password,
      firstName,
      lastName,
      role = "DEVELOPER",
    } = req.body;
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists)
      return res
        .status(409)
        .json({ success: false, message: "Email ya registrado" });
    const rounds = parseInt(process.env.BCRYPT_ROUNDS || "12", 10);
    const hash = await bcrypt.hash(password, rounds);
    const user = await prisma.user.create({
      data: { email, password: hash, firstName, lastName, role },
    });
    res.status(201).json({ success: true, data: sanitize(user) });
  } catch {
    res.status(500).json({ success: false, message: "Error creando usuario" });
  }
};

exports.update = async (req, res) => {
  try {
    const { id } = req.params;
    // Permitir si es el propio usuario o admin
    if (req.user.userId !== id && req.user.role !== "ADMIN") {
      return res
        .status(403)
        .json({ success: false, message: "Acceso denegado" });
    }
    const { firstName, lastName, password, role, isActive } = req.body;
    const data = { firstName, lastName };
    if (typeof isActive === "boolean" && req.user.role === "ADMIN")
      data.isActive = isActive;
    if (role && req.user.role === "ADMIN") data.role = role;
    if (password) {
      const rounds = parseInt(process.env.BCRYPT_ROUNDS || "12", 10);
      data.password = await bcrypt.hash(password, rounds);
    }
    const user = await prisma.user.update({ where: { id }, data });
    res.json({ success: true, data: sanitize(user) });
  } catch {
    if (e.code === "P2025")
      return res.status(404).json({ success: false, message: "No encontrado" });
    res
      .status(500)
      .json({ success: false, message: "Error actualizando usuario" });
  }
};

exports.remove = async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.user.delete({ where: { id } });
    res.json({ success: true });
  } catch {
    if (code === "P2025")
      return res.status(404).json({ success: false, message: "No encontrado" });
    res
      .status(500)
      .json({ success: false, message: "Error eliminando usuario" });
  }
};
