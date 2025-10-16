const { NotificationLevel, NotificationType } = require("@prisma/client");
const { sendMail } = require("./email");

/**
 * Crea una notificación en DB.
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {{ projectId?: string|null, userId?: string|null, type: NotificationType, level?: NotificationLevel, title: string, message?: string }} p
 */
async function createNotification(prisma, p) {
  const payload = {
    projectId: p.projectId ?? null,
    userId: p.userId ?? null,
    type: p.type,
    level: p.level || NotificationLevel.INFO,
    title: p.title,
    message: p.message || null,
  };
  return prisma.notification.create({ data: payload });
}

async function maybeEmailNotification(prisma, notif) {
  try {
    if (process.env.EMAIL_NOTIFICATIONS !== "true") return;

    if (!notif.projectId) return;
    const project = await prisma.project.findUnique({
      where: { id: notif.projectId },
      select: { createdBy: { select: { email: true } }, name: true },
    });
    const to = project?.createdBy?.email;
    if (!to) return;

    await sendMail({
      to,
      subject: `[Trazabilidad] ${notif.title}`,
      html: `
        <h2>${notif.title}</h2>
        <p>${notif.message || ""}</p>
        <p><b>Proyecto:</b> ${project?.name || notif.projectId}</p>
        <hr/>
        <small>Notificación automática — Dashboard de Trazabilidad</small>
      `,
    });
  } catch (e) {
    console.error("email notification error:", e?.message || e);
  }
}

module.exports = {
  createNotification,
  maybeEmailNotification,
};
