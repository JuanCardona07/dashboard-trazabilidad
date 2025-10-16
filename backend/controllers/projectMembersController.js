const { PrismaClient } = require("@prisma/client");
const Joi = require("joi");
const prisma = new PrismaClient();

const roleQ = Joi.string().valid(
  "OWNER",
  "MAINTAINER",
  "DEVELOPER",
  "QA",
  "VIEWER"
);

async function ensureOwnerOrMaintainer(prisma, req, res, projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { createdById: true },
  });

  if (!project) {
    res.status(404).json({ success: false, message: "Proyecto no encontrado" });
    return null;
  }

  if (req.user.role === "ADMIN") return project;
  if (project.createdById === req.user.userId) return project;

  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: req.user.userId } },
    select: { role: true },
  });

  if (!member || (member.role !== "OWNER" && member.role !== "MAINTAINER")) {
    res.status(403).json({ success: false, message: "Acceso denegado" });
    return null;
  }

  return project;
}

async function ensureMemberOrAdmin(prisma, req, res, projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { createdById: true },
  });

  if (!project) {
    res.status(404).json({ success: false, message: "Proyecto no encontrado" });
    return null;
  }

  if (req.user.role === "ADMIN") return project;
  if (project.createdById === req.user.userId) return project;

  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: req.user.userId } },
    select: { role: true },
  });

  if (!member) {
    res.status(403).json({ success: false, message: "Acceso denegado" });
    return null;
  }

  return project;
}

exports.list = async (req, res) => {
  try {
    const { projectId } = req.params;

    const ok = await ensureMemberOrAdmin(prisma, req, res, projectId);
    if (!ok) return;

    const members = await prisma.projectMember.findMany({
      where: { projectId },
      select: {
        userId: true,
        role: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            isActive: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return res.json({ success: true, data: members });
  } catch (e) {
    console.error("projectMembers.list error:", e);
    res.status(500).json({
      success: false,
      message: "Error listando miembros",
    });
  }
};

const addQ = Joi.object({
  email: Joi.string().email().required(),
  role: roleQ.required(),
});

exports.add = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { error, value } = addQ.validate(req.body);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const ok = await ensureOwnerOrMaintainer(prisma, req, res, projectId);
    if (!ok) return;

    const user = await prisma.user.findUnique({
      where: { email: value.email },
      select: { id: true, email: true, isActive: true },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Usuario no encontrado",
      });
    }

    if (!user.isActive) {
      return res.status(400).json({
        success: false,
        message: "El usuario está desactivado",
      });
    }

    // Prevenir múltiples OWNER (opcional)
    if (value.role === "OWNER") {
      const existingOwners = await prisma.projectMember.count({
        where: { projectId, role: "OWNER" },
      });
      if (existingOwners > 0) {
        return res.status(400).json({
          success: false,
          message: "El proyecto ya tiene un OWNER",
        });
      }
    }

    const created = await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: user.id } },
      update: { role: value.role },
      create: { projectId, userId: user.id, role: value.role },
      select: {
        userId: true,
        role: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            isActive: true,
          },
        },
      },
    });

    return res.status(201).json({ success: true, data: created });
  } catch (e) {
    console.error("projectMembers.add error:", e);
    res.status(500).json({
      success: false,
      message: "Error agregando miembro",
    });
  }
};

const updateQ = Joi.object({
  role: roleQ.required(),
});

exports.update = async (req, res) => {
  try {
    const { projectId, userId } = req.params;
    const { error, value } = updateQ.validate(req.body);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const ok = await ensureOwnerOrMaintainer(prisma, req, res, projectId);
    if (!ok) return;

    const current = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { role: true },
    });

    if (!current) {
      return res.status(404).json({
        success: false,
        message: "Miembro no encontrado",
      });
    }

    // Prevenir dejar el proyecto sin OWNER
    if (current.role === "OWNER" && value.role !== "OWNER") {
      const owners = await prisma.projectMember.count({
        where: { projectId, role: "OWNER" },
      });
      if (owners <= 1) {
        return res.status(400).json({
          success: false,
          message: "No puedes remover el único OWNER del proyecto",
        });
      }
    }

    const updated = await prisma.projectMember.update({
      where: { projectId_userId: { projectId, userId } },
      data: { role: value.role },
      select: {
        userId: true,
        role: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    return res.json({ success: true, data: updated });
  } catch (e) {
    console.error("projectMembers.update error:", e);
    res.status(500).json({
      success: false,
      message: "Error actualizando rol",
    });
  }
};

exports.remove = async (req, res) => {
  try {
    const { projectId, userId } = req.params;

    const ok = await ensureOwnerOrMaintainer(prisma, req, res, projectId);
    if (!ok) return;

    const current = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { role: true },
    });

    if (!current) {
      return res.status(404).json({
        success: false,
        message: "Miembro no encontrado",
      });
    }

    // Prevenir eliminar al único OWNER
    if (current.role === "OWNER") {
      const owners = await prisma.projectMember.count({
        where: { projectId, role: "OWNER" },
      });
      if (owners <= 1) {
        return res.status(400).json({
          success: false,
          message: "No puedes eliminar al único OWNER del proyecto",
        });
      }
    }

    await prisma.projectMember.delete({
      where: { projectId_userId: { projectId, userId } },
    });

    return res.json({ success: true, message: "Miembro eliminado" });
  } catch (e) {
    console.error("projectMembers.remove error:", e);
    res.status(500).json({
      success: false,
      message: "Error eliminando miembro",
    });
  }
};

exports.clone = async (req, res) => {
  const { projectId } = req.params;

  try {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
      },
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Proyecto no encontrado",
      });
    }

    // Validar permisos
    if (
      req.user.role !== "ADMIN" &&
      project.createdById !== req.user.userId
    ) {
      const member = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: { projectId, userId: req.user.userId },
        },
        select: { role: true },
      });
      if (
        !member ||
        (member.role !== "OWNER" && member.role !== "MAINTAINER")
      ) {
        return res.status(403).json({
          success: false,
          message: "Acceso denegado",
        });
      }
    }

    // Obtener entidades del proyecto original
    const [requirements, tests, traceabilityLinks] = await Promise.all([
      prisma.requirement.findMany({
        where: { projectId },
        select: {
          code: true,
          title: true,
          description: true,
          priority: true,
          status: true,
          acceptanceCriteria: true,
        },
      }),
      prisma.test.findMany({
        where: { projectId },
        select: {
          name: true,
          description: true,
          testType: true,
          status: true,
          filePath: true,
        },
      }),
      prisma.traceability.findMany({
        where: { projectId },
        select: {
          requirementId: true,
          testId: true,
          coveragePercentage: true,
          notes: true,
        },
      }),
    ]);

    // Crear nuevo proyecto
    const newProject = await prisma.project.create({
      data: {
        name: `${project.name} (clon)`,
        description: project.description,
        createdById: req.user.userId,
      },
    });

    // Mapeos de IDs antiguos a nuevos
    const requirementIdMap = new Map();
    const testIdMap = new Map();

    // Crear requirements en el clon
    for (let i = 0; i < requirements.length; i++) {
      const req = requirements[i];
      const created = await prisma.requirement.create({
        data: {
          projectId: newProject.id,
          code: req.code,
          title: req.title,
          description: req.description,
          priority: req.priority,
          status: req.status,
          acceptanceCriteria: req.acceptanceCriteria,
        },
        select: { id: true },
      });
      requirementIdMap.set(i, created.id);
    }

    // Crear tests en el clon
    for (let i = 0; i < tests.length; i++) {
      const test = tests[i];
      const created = await prisma.test.create({
        data: {
          projectId: newProject.id,
          name: test.name,
          description: test.description,
          testType: test.testType,
          status: test.status,
          filePath: test.filePath,
        },
        select: { id: true },
      });
      testIdMap.set(i, created.id);
    }

    for (const link of traceabilityLinks) {
      const oldReqIdx = requirements.findIndex(
        (r) => r.id === link.requirementId
      );
      const oldTestIdx = tests.findIndex((t) => t.id === link.testId);

      if (oldReqIdx !== -1 && oldTestIdx !== -1) {
        const newReqId = requirementIdMap.get(oldReqIdx);
        const newTestId = testIdMap.get(oldTestIdx);

        if (newReqId && newTestId) {
          await prisma.traceability.create({
            data: {
              projectId: newProject.id,
              requirementId: newReqId,
              testId: newTestId,
              coveragePercentage: link.coveragePercentage || 0,
              notes: link.notes,
            },
          });
        }
      }
    }

    // Asignar usuario actual como OWNER del clon
    await prisma.projectMember.create({
      data: {
        projectId: newProject.id,
        userId: req.user.userId,
        role: "OWNER",
      },
    });

    return res.status(201).json({
      success: true,
      message: "Proyecto clonado exitosamente",
      data: newProject,
    });
  } catch (e) {
    console.error("projectMembers.clone error:", e);
    res.status(500).json({
      success: false,
      message: "Error clonando proyecto",
    });
  }
};
