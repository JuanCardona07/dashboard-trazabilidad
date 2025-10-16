const Joi = require("joi");
const prisma = require("../prismaClient");
const { ensureProjectRole } = require("../utils/permissions");

const listQ = Joi.object({
  projectId: Joi.string().allow("", null),
  unread: Joi.boolean().truthy("1", "true").falsy("0", "false"),
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(20),
});

exports.list = async (req, res) => {
  try {
    const { error, value } = listQ.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const { projectId, unread, page, pageSize } = value;

    // Si se filtra por proyecto, validar permisos
    if (projectId) {
      const ok = await ensureProjectRole(
        prisma,
        req,
        res,
        projectId,
        "VIEWER"
      );
      if (!ok) return;
    }

    // Construcción de filtros
    const where = {
      ...(projectId && { projectId }),
      ...(unread && { isRead: false }),
      // Solo admin ve todas las notificaciones; otros ven las suyas o del proyecto
      ...(req.user.role !== "ADMIN" && {
        OR: [{ userId: req.user.userId }, { userId: null }],
      }),
    };

    const [total, data] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          isRead: true,
          userId: true,
          projectId: true,
          createdAt: true,
          project: { select: { name: true } },
        },
      }),
    ]);

    res.json({
      success: true,
      data,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (e) {
    console.error("notifications.list error:", e);
    res.status(500).json({
      success: false,
      message: "Error listando notificaciones",
    });
  }
};

exports.markRead = async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await prisma.notification.findUnique({
      where: { id },
      select: { id: true, userId: true, projectId: true, isRead: true },
    });

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notificación no encontrada",
      });
    }

    // Validar permisos: owner, dueño del proyecto, o admin
    const isOwner = req.user.role === "ADMIN" || !notification.userId ||
                    notification.userId === req.user.userId;

    if (!isOwner && notification.projectId) {
      const project = await prisma.project.findUnique({
        where: { id: notification.projectId },
        select: { createdById: true },
      });
      if (!project || (req.user.role !== "ADMIN" &&
          project.createdById !== req.user.userId)) {
        return res.status(403).json({
          success: false,
          message: "Acceso denegado",
        });
      }
    }

    if (isOwner === false) {
      return res.status(403).json({
        success: false,
        message: "Acceso denegado",
      });
    }

    if (notification.isRead) {
      return res.json({
        success: true,
        message: "Notificación ya estaba leída",
      });
    }

    await prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });

    res.json({ success: true, message: "Notificación marcada como leída" });
  } catch (e) {
    console.error("markRead error:", e);
    res.status(500).json({
      success: false,
      message: "Error marcando notificación como leída",
    });
  }
};

exports.markAllRead = async (req, res) => {
  try {
    const { projectId } = req.body || {};

    // Si se filtra por proyecto, validar permisos
    if (projectId) {
      const ok = await ensureProjectRole(
        prisma,
        req,
        res,
        projectId,
        "VIEWER"
      );
      if (!ok) return;
    }

    const where = {
      isRead: false,
      ...(projectId && { projectId }),
      // Solo admin puede marcar todas; otros marcan las suyas
      ...(req.user.role !== "ADMIN" && {
        OR: [{ userId: req.user.userId }, { userId: null }],
      }),
    };

    const result = await prisma.notification.updateMany({
      where,
      data: { isRead: true },
    });

    res.json({
      success: true,
      message: `${result.count} notificación(es) marcada(s) como leída(s)`,
      updated: result.count,
    });
  } catch (e) {
    console.error("markAllRead error:", e);
    res.status(500).json({
      success: false,
      message: "Error marcando notificaciones como leídas",
    });
  }
};

exports.delete = async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await prisma.notification.findUnique({
      where: { id },
      select: { userId: true, projectId: true },
    });

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notificación no encontrada",
      });
    }

    // Solo owner, dueño del proyecto, o admin pueden eliminar
    if (
      req.user.role !== "ADMIN" &&
      notification.userId &&
      notification.userId !== req.user.userId
    ) {
      return res.status(403).json({
        success: false,
        message: "Acceso denegado",
      });
    }

    if (notification.projectId) {
      const project = await prisma.project.findUnique({
        where: { id: notification.projectId },
        select: { createdById: true },
      });
      if (
        project &&
        req.user.role !== "ADMIN" &&
        project.createdById !== req.user.userId
      ) {
        return res.status(403).json({
          success: false,
          message: "Acceso denegado",
        });
      }
    }

    await prisma.notification.delete({ where: { id } });

    res.json({ success: true, message: "Notificación eliminada" });
  } catch (e) {
    console.error("delete error:", e);
    res.status(500).json({
      success: false,
      message: "Error eliminando notificación",
    });
  }
};

exports.unreadCount = async (req, res) => {
  try {
    const { projectId } = req.query;

    const where = {
      isRead: false,
      ...(projectId && { projectId }),
      ...(req.user.role !== "ADMIN" && {
        OR: [{ userId: req.user.userId }, { userId: null }],
      }),
    };

    const count = await prisma.notification.count({ where });

    res.json({
      success: true,
      data: { unreadCount: count },
    });
  } catch (e) {
    console.error("unreadCount error:", e);
    res.status(500).json({
      success: false,
      message: "Error obteniendo contador de no leídas",
    });
  }
};
