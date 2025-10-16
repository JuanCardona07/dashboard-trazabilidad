const Joi = require("joi");
const prisma = require("../prismaClient");
const { ensureProjectRole } = require("../utils/permissions");

const qSchema = Joi.object({
  projectId: Joi.string().required(),
});

function calculatePercentage(numerator, denominator) {
  if (denominator === 0) return 0;
  return Math.round((numerator * 10000) / denominator) / 100;
}

exports.coverage = async (req, res) => {
  try {
    const { error, value } = qSchema.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "projectId es requerido",
        errors: error.details.map((d) => d.message),
      });
    }

    const { projectId } = value;

    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    // Obtener datos en paralelo
    const [requirements, tests, traceabilityLinks] = await Promise.all([
      prisma.requirement.findMany({
        where: { projectId, deletedAt: null },
        select: { id: true, priority: true, status: true },
      }),
      prisma.test.findMany({
        where: { projectId, deletedAt: null },
        select: { id: true, status: true, testType: true },
      }),
      prisma.traceability.findMany({
        where: { projectId },
        select: { requirementId: true, testId: true },
        include: { test: { select: { status: true } } },
      }),
    ]);

    // Totales básicos
    const totalRequirements = requirements.length;
    const totalTests = tests.length;
    const totalLinks = traceabilityLinks.length;

    // Requisitos con al menos un enlace
    const requirementsWithLinks = new Set(
      traceabilityLinks.map((l) => l.requirementId)
    );
    const countWithLinks = requirementsWithLinks.size;

    // Requisitos con al menos una prueba PASSED
    const requirementsWithPassed = new Set(
      traceabilityLinks
        .filter((l) => l.test?.status === "PASSED")
        .map((l) => l.requirementId)
    );
    const countWithPassed = requirementsWithPassed.size;

    // Calcular porcentajes
    const coveragePercent = calculatePercentage(countWithLinks, totalRequirements);
    const passedCoveragePercent = calculatePercentage(
      countWithPassed,
      totalRequirements
    );

    // Desglose por prioridad
    const priorityOrder = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
    const byPriority = priorityOrder.map((priority) => {
      const reqsByPriority = requirements.filter((r) => r.priority === priority);
      const withLinks = reqsByPriority.filter((r) =>
        requirementsWithLinks.has(r.id)
      );
      const withPassed = reqsByPriority.filter((r) =>
        requirementsWithPassed.has(r.id)
      );

      return {
        priority,
        requirements: reqsByPriority.length,
        withLinks: withLinks.length,
        withPassed: withPassed.length,
        coveragePercent: calculatePercentage(
          withLinks.length,
          reqsByPriority.length
        ),
        passedCoveragePercent: calculatePercentage(
          withPassed.length,
          reqsByPriority.length
        ),
      };
    });

    // Estados de requisitos
    const requirementStatuses = ["DRAFT", "APPROVED", "IMPLEMENTED", "TESTED"];
    const requirementStatus = requirementStatuses.map((status) => ({
      status,
      count: requirements.filter((r) => r.status === status).length,
    }));

    // Estados de pruebas
    const testStatuses = ["PENDING", "PASSED", "FAILED", "SKIPPED"];
    const testStatus = testStatuses.map((status) => ({
      status,
      count: tests.filter((t) => t.status === status).length,
    }));

    // Tipos de prueba
    const testTypes = ["UNIT", "INTEGRATION", "E2E", "PERFORMANCE"];
    const testsByType = testTypes.map((type) => ({
      type,
      count: tests.filter((t) => t.testType === type).length,
    }));

    return res.json({
      success: true,
      data: {
        projectId,
        totals: {
          requirements: totalRequirements,
          tests: totalTests,
          links: totalLinks,
          requirementsWithLinks: countWithLinks,
          requirementsWithPassed: countWithPassed,
          coveragePercent,
          passedCoveragePercent,
        },
        byPriority,
        requirementStatus,
        testStatus,
        testsByType,
        summary: [
          { label: "Requisitos totales", value: totalRequirements },
          { label: "Pruebas totales", value: totalTests },
          { label: "Enlaces de trazabilidad", value: totalLinks },
          { label: "Requisitos con enlaces", value: countWithLinks },
          { label: "Requisitos con prueba PASSED", value: countWithPassed },
          { label: "Cobertura general (%)", value: coveragePercent },
          { label: "Cobertura verificada (%)", value: passedCoveragePercent },
        ],
      },
    });
  } catch (e) {
    console.error("Error metrics.coverage:", e);
    return res
      .status(500)
      .json({ success: false, message: "Error calculando métricas" });
  }
};

exports.traceabilityMatrix = async (req, res) => {
  try {
    const { error, value } = qSchema.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "projectId es requerido",
      });
    }

    const { projectId } = value;

    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    const requirements = await prisma.requirement.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true, code: true, title: true },
      orderBy: { code: "asc" },
    });

    const tests = await prisma.test.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true, name: true, status: true },
      orderBy: { name: "asc" },
    });

    const links = await prisma.traceability.findMany({
      where: { projectId },
      select: { requirementId: true, testId: true },
    });

    const linkSet = new Set(
      links.map((l) => `${l.requirementId}|${l.testId}`)
    );

    const matrix = requirements.map((req) => ({
      requirementId: req.id,
      requirementCode: req.code,
      requirementTitle: req.title,
      linkedTests: tests
        .filter((t) => linkSet.has(`${req.id}|${t.id}`))
        .map((t) => ({
          testId: t.id,
          testName: t.name,
          status: t.status,
        })),
    }));

    return res.json({
      success: true,
      data: {
        projectId,
        matrix,
        stats: {
          totalRequirements: requirements.length,
          totalTests: tests.length,
          requirementsWithoutLinks: matrix.filter(
            (m) => m.linkedTests.length === 0
          ).length,
        },
      },
    });
  } catch (e) {
    console.error("Error metrics.traceabilityMatrix:", e);
    return res
      .status(500)
      .json({ success: false, message: "Error obteniendo matriz de trazabilidad" });
  }
};

exports.gaps = async (req, res) => {
  try {
    const { error, value } = qSchema.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "projectId es requerido",
      });
    }

    const { projectId } = value;

    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    const requirements = await prisma.requirement.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true, code: true, title: true, priority: true, status: true },
    });

    const links = await prisma.traceability.findMany({
      where: { projectId },
      select: { requirementId: true },
    });

    const linkedReqIds = new Set(links.map((l) => l.requirementId));

    const gaps = requirements
      .filter((r) => !linkedReqIds.has(r.id))
      .map((r) => ({
        requirementId: r.id,
        code: r.code,
        title: r.title,
        priority: r.priority,
        status: r.status,
      }))
      .sort((a, b) => {
        const priorityOrder = {
          CRITICAL: 0,
          HIGH: 1,
          MEDIUM: 2,
          LOW: 3,
        };
        return (
          (priorityOrder[a.priority] || 999) -
          (priorityOrder[b.priority] || 999)
        );
      });

    const gapsByPriority = {
      CRITICAL: gaps.filter((g) => g.priority === "CRITICAL").length,
      HIGH: gaps.filter((g) => g.priority === "HIGH").length,
      MEDIUM: gaps.filter((g) => g.priority === "MEDIUM").length,
      LOW: gaps.filter((g) => g.priority === "LOW").length,
    };

    return res.json({
      success: true,
      data: {
        projectId,
        totalGaps: gaps.length,
        gapsByPriority,
        gaps,
      },
    });
  } catch (e) {
    console.error("Error metrics.gaps:", e);
    return res
      .status(500)
      .json({ success: false, message: "Error identificando brechas" });
  }
};
