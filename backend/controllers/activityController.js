const { PrismaClient } = require("@prisma/client");
const Joi = require("joi");
const prisma = new PrismaClient();

const listQ = Joi.object({
  projectId: Joi.string().required(),
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(10),
  search: Joi.string().allow("", null),
  entityType: [Joi.string(), Joi.array().items(Joi.string())],
  action: [Joi.string(), Joi.array().items(Joi.string())],
  userId: Joi.string().allow("", null),
  from: Joi.date().iso(),
  to: Joi.date().iso(),
  sort: Joi.string().valid("createdAt", "action", "entityType", "userId"),
  order: Joi.string().valid("asc", "desc"),
  format: Joi.string().valid("csv").insensitive(),
});

const DEFAULT_ORDER = [{ createdAt: "desc" }];
const EXPORT_LIMIT = Number(process.env.EXPORT_LIMIT || 10000);

function arr(v) {
  if (!v) return undefined;
  if (Array.isArray(v)) return v.filter(Boolean);
  return String(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function ensureMemberOrAdmin(req, res, projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, createdById: true },
  });
  if (!project) {
    res.status(404).json({ success: false, message: "Proyecto no encontrado" });
    return null;
  }
  if (req.user.role === "ADMIN" || project.createdById === req.user.userId)
    return project;
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: req.user.userId } },
    select: { userId: true },
  });
  if (!member) {
    res.status(403).json({ success: false, message: "Acceso denegado" });
    return null;
  }
  return project;
}

function toCsv(rows, headers) {
  const esc = (v) => {
    if (v == null) return "";
    const s =
      v instanceof Date
        ? v.toISOString()
        : typeof v === "string"
        ? v
        : JSON.stringify(v);
    const needs = /[",\n;]/.test(s);
    const doubled = s.replace(/"/g, '""');
    return needs ? `"${doubled}"` : doubled;
  };
  const head = headers.map((h) => esc(h.label)).join(",");
  const body = rows
    .map((r) => headers.map((h) => esc(r[h.key])).join(","))
    .join("\n");
  return "\uFEFF" + head + "\n" + body + "\n";
}

exports.list = async (req, res) => {
  try {
    const { error, value } = listQ.validate(req.query);
    if (error) {
      return res
        .status(400)
        .json({ success: false, message: error.details[0].message });
    }
    const {
      projectId,
      page,
      pageSize,
      search,
      entityType,
      action,
      userId,
      from,
      to,
      sort,
      order,
      format,
    } = value;

    // Validar que from <= to si ambas fechas están presentes
    if (from && to && new Date(from) > new Date(to)) {
      return res.status(400).json({
        success: false,
        message: "La fecha 'from' debe ser menor o igual a 'to'",
      });
    }

    const ok = await ensureMemberOrAdmin(req, res, projectId);
    if (!ok) return;

    const orderBy = sort ? [{ [sort]: order || "desc" }] : DEFAULT_ORDER;

    const where = {
      projectId,
      ...(search && {
        OR: [
          { message: { contains: search, mode: "insensitive" } },
          { metaText: { contains: search, mode: "insensitive" } },
        ],
      }),
      ...(arr(entityType)?.length
        ? { entityType: { in: arr(entityType) } }
        : {}),
      ...(arr(action)?.length ? { action: { in: arr(action) } } : {}),
      ...(userId ? { userId } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    };

    if ((format || "").toLowerCase() === "csv") {
      const rows = await prisma.activityLog.findMany({
        where,
        orderBy,
        take: EXPORT_LIMIT,
        select: {
          createdAt: true,
          userId: true,
          entityType: true,
          action: true,
          entityId: true,
          message: true,
        },
      });

      // Advertencia si alcanza el límite de exportación
      const hasMoreRows =
        rows.length >= EXPORT_LIMIT
          ? `(Nota: Se limitó a ${EXPORT_LIMIT} registros)`
          : "";

      const csv = toCsv(rows, [
        { key: "createdAt", label: "Fecha" },
        { key: "userId", label: "Usuario" },
        { key: "entityType", label: "Entidad" },
        { key: "action", label: "Acción" },
        { key: "entityId", label: "Entidad ID" },
        { key: "message", label: "Mensaje" },
      ]);

      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
      const fn = `activity_${projectId}_${timestamp}.csv`;

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fn}"`);
      if (hasMoreRows) {
        res.setHeader("X-Export-Warning", hasMoreRows);
      }

      return res.status(200).send(csv);
    }

    const [total, rows] = await Promise.all([
      prisma.activityLog.count({ where }),
      prisma.activityLog.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          createdAt: true,
          userId: true,
          entityType: true,
          action: true,
          entityId: true,
          message: true,
          user: { select: { email: true, name: true } },
        },
      }),
    ]);

    return res.json({
      success: true,
      data: rows,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (e) {
    console.error("activity.list error:", e);
    res
      .status(500)
      .json({ success: false, message: "Error listando actividad" });
  }
};
