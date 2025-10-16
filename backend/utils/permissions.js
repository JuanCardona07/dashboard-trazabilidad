const ROLE_WEIGHT = {
  OWNER: 4,
  MAINTAINER: 3,
  CONTRIBUTOR: 2,
  VIEWER: 1,
};

function roleMeets(minRole, gotRole) {
  if (!minRole || !gotRole) return false;
  return (ROLE_WEIGHT[gotRole] || 0) >= (ROLE_WEIGHT[minRole] || 0);
}

async function getUserProjectRole(prisma, user, projectId) {
  if (!user) return null;
  if (user.role === "ADMIN") return "OWNER"; 

  // 1) si es creador del proyecto => OWNER
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { createdById: true },
  });
  if (!project) return null;
  if (project.createdById === user.userId) return "OWNER";

  // 2) miembro explícito
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: user.userId } },
    select: { role: true },
  });
  return member?.role || null;
}

async function ensureProjectRole(prisma, req, res, projectId, minRole) {
  const role = await getUserProjectRole(prisma, req.user, projectId);
  if (!role || !roleMeets(minRole, role)) {
    res.status(403).json({ success: false, message: "Acceso denegado" });
    return null;
  }
  return role;
}

module.exports = {
  ROLE_WEIGHT,
  roleMeets,
  getUserProjectRole,
  ensureProjectRole,
};
