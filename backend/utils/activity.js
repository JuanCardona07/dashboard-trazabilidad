function getIp(req) {
  return (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.connection?.remoteAddress ||
    req.ip ||
    null
  );
}

/**
 * Registra una actividad de auditoría.
 * @param {import("@prisma/client").PrismaClient} prisma
 * @param {{
 *  req: import("express").Request,
 *  projectId?: string|null,
 *  userId?: string|null,
 *  entityType: import("@prisma/client").ActivityEntity,
 *  entityId?: string|null,
 *  action: import("@prisma/client").ActivityAction,
 *  message: string,
 *  meta?: any
 * }} p
 */
async function logActivity(prisma, p) {
  const {
    req,
    projectId = null,
    userId,
    entityType,
    entityId = null,
    action,
    message,
    meta,
  } = p;
  const uid = userId || req?.user?.userId || null;

  try {
    await prisma.activity.create({
      data: {
        projectId: projectId || null,
        userId: uid,
        entityType,
        entityId,
        action,
        message,
        meta: meta ?? null,
        ip: getIp(req),
        userAgent: req?.headers?.["user-agent"] || null,
      },
    });
  } catch (e) {
    console.error("logActivity error:", e?.message || e);
  }
}

module.exports = { logActivity };
