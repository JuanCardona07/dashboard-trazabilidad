const Joi = require("joi");
const fs = require("fs/promises");
const fsSync = require("fs");
const path = require("path");
const prisma = require("../prismaClient");
const { ensureDir, htmlToPdfFile, htmlToPdfBuffer } = require("../utils/pdf");
const { ensureProjectRole } = require("../utils/permissions");
const { broadcast } = require("../eventsHub");

const renderCoverageHTML = require("../templates/coverageReportTemplate");
const renderMatrixHTML = require("../templates/matrixReportTemplate");

const UPLOAD_PATH = process.env.UPLOAD_PATH || path.join(__dirname, "..", "uploads");
const REPORTS_DIR = path.join(UPLOAD_PATH, "reports");

(async () => {
  try {
    await ensureDir(REPORTS_DIR);
  } catch (e) {
    console.warn("No se pudo asegurar REPORTS_DIR en boot:", e?.message || e);
  }
})();

const projectQ = Joi.object({ projectId: Joi.string().required() });

const generateQ = Joi.object({
  projectId: Joi.string().required(),
  format: Joi.string().valid("json", "pdf").default("json"),
});

async function computeCoverage(projectId) {
  const [requirements, tests, links] = await Promise.all([
    prisma.requirement.findMany({
      where: { projectId, deletedAt: null },
      select: {
        id: true,
        priority: true,
        status: true,
        code: true,
        title: true,
      },
    }),
    prisma.test.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true, status: true, name: true, testType: true },
    }),
    prisma.traceability.findMany({
      where: { projectId },
      select: { requirementId: true, testId: true },
      include: { test: { select: { status: true } } },
    }),
  ]);

  const totalReq = requirements.length;
  const totalTests = tests.length;

  const coveredReqIds = new Set(links.map((l) => l.requirementId));
  const reqWithLinks = requirements.filter((r) => coveredReqIds.has(r.id)).length;

  const coveragePercent = totalReq
    ? Math.round((reqWithLinks * 10000) / totalReq) / 100
    : 0;

  const coveredByPassedReqIds = new Set(
    links
      .filter((l) => l.test?.status === "PASSED")
      .map((l) => l.requirementId)
  );
  const reqWithPassed = requirements.filter((r) =>
    coveredByPassedReqIds.has(r.id)
  ).length;

  const passedCoveragePercent = totalReq
    ? Math.round((reqWithPassed * 10000) / totalReq) / 100
    : 0;

  const byPriority = ["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((p) => {
    const reqs = requirements.filter((r) => r.priority === p);
    const withLinks = reqs.filter((r) => coveredReqIds.has(r.id));
    const withPassed = reqs.filter((r) => coveredByPassedReqIds.has(r.id));
    return {
      priority: p,
      requirements: reqs.length,
      withLinks: withLinks.length,
      withPassed: withPassed.length,
      coveragePercent: reqs.length
        ? Math.round((withLinks.length * 10000) / reqs.length) / 100
        : 0,
      passedCoveragePercent: reqs.length
        ? Math.round((withPassed.length * 10000) / reqs.length) / 100
        : 0,
    };
  });

  const byTestType = ["UNIT", "INTEGRATION", "E2E", "PERFORMANCE"].map((type) => ({
    testType: type,
    count: tests.filter((t) => t.testType === type).length,
  }));

  return {
    totals: {
      requirements: totalReq,
      tests: totalTests,
      links: links.length,
      requirementsWithLinks: reqWithLinks,
      coveragePercent,
      requirementsWithPassed: reqWithPassed,
      passedCoveragePercent,
    },
    byPriority,
    byTestType,
    requirementStatus: ["DRAFT", "APPROVED", "IMPLEMENTED", "TESTED"].map((s) => ({
      status: s,
      count: requirements.filter((r) => r.status === s).length,
    })),
    testStatus: ["PENDING", "PASSED", "FAILED", "SKIPPED"].map((s) => ({
      status: s,
      count: tests.filter((t) => t.status === s).length,
    })),
  };
}

exports.generateCoverage = async (req, res) => {
  try {
    const { error, value } = generateQ.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const { projectId, format } = value;
    const project = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!project) return;

    const metrics = await computeCoverage(projectId);
    const userId = req.user?.userId || req.user?.id || null;

    let report = await prisma.report.create({
      data: {
        projectId,
        generatedById: userId,
        reportType: "COVERAGE",
        reportData: metrics,
        fileName: null,
      },
    });

    try {
      broadcast("report_created", {
        projectId,
        id: report.id,
        reportType: report.reportType,
        createdAt: report.createdAt,
        formatRequested: format,
      });
    } catch (e) {
      console.warn("SSE broadcast failed:", e);
    }

    if (format === "pdf") {
      try {
        await ensureDir(REPORTS_DIR);
      } catch (e) {
        console.warn("Could not ensure REPORTS_DIR:", e);
      }

      const html = renderCoverageHTML({
        project,
        metrics,
        generatedAt: new Date().toISOString(),
      });

      const filename = `coverage_${projectId}_${report.id}.pdf`;
      const outFile = path.join(REPORTS_DIR, filename);

      await htmlToPdfFile(html, outFile);

      report = await prisma.report.update({
        where: { id: report.id },
        data: { fileName: filename },
      });

      try {
        broadcast("report_pdf_ready", {
          projectId,
          reportId: report.id,
          fileName: report.fileName,
          at: new Date().toISOString(),
        });
      } catch (e) {
        console.warn("SSE broadcast failed:", e);
      }
    }

    res.status(201).json({ success: true, data: report });
  } catch (e) {
    console.error("generateCoverage error:", e);
    res.status(500).json({
      success: false,
      message: "Error generando reporte",
    });
  }
};

exports.listByProject = async (req, res) => {
  try {
    const { error, value } = projectQ.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const ok = await ensureProjectRole(prisma, req, res, value.projectId, "VIEWER");
    if (!ok) return;

    const reports = await prisma.report.findMany({
      where: { projectId: value.projectId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        reportType: true,
        createdAt: true,
        fileName: true,
        generatedBy: { select: { email: true } },
      },
    });

    res.json({ success: true, data: reports });
  } catch (e) {
    console.error("listByProject error:", e);
    res.status(500).json({
      success: false,
      message: "Error listando reportes",
    });
  }
};

exports.getById = async (req, res) => {
  try {
    const report = await prisma.report.findUnique({
      where: { id: req.params.id },
      include: { generatedBy: { select: { email: true } } },
    });

    if (!report) {
      return res.status(404).json({
        success: false,
        message: "Reporte no encontrado",
      });
    }

    const ok = await ensureProjectRole(prisma, req, res, report.projectId, "VIEWER");
    if (!ok) return;

    res.json({ success: true, data: report });
  } catch (e) {
    console.error("getById error:", e);
    res.status(500).json({
      success: false,
      message: "Error obteniendo reporte",
    });
  }
};

exports.downloadJson = async (req, res) => {
  try {
    const report = await prisma.report.findUnique({
      where: { id: req.params.id },
    });

    if (!report) {
      return res.status(404).json({
        success: false,
        message: "Reporte no encontrado",
      });
    }

    const ok = await ensureProjectRole(prisma, req, res, report.projectId, "VIEWER");
    if (!ok) return;

    const filename = `report_${report.reportType.toLowerCase()}_${report.id}.json`;
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.send(JSON.stringify(report.reportData, null, 2));
  } catch (e) {
    console.error("downloadJson error:", e);
    res.status(500).json({
      success: false,
      message: "Error descargando JSON",
    });
  }
};

exports.downloadPdf = async (req, res) => {
  try {
    const report = await prisma.report.findUnique({
      where: { id: req.params.id },
    });

    if (!report) {
      return res.status(404).json({
        success: false,
        message: "Reporte no encontrado",
      });
    }

    const project = await ensureProjectRole(
      prisma,
      req,
      res,
      report.projectId,
      "VIEWER"
    );
    if (!project) return;

    const filename = report.fileName || `coverage_${report.projectId}_${report.id}.pdf`;
    const filePath = path.join(REPORTS_DIR, filename);

    // Generar PDF si no existe
    if (!fsSync.existsSync(filePath)) {
      await ensureDir(REPORTS_DIR);
      const html = renderCoverageHTML({
        project,
        metrics: report.reportData,
        generatedAt: report.createdAt?.toISOString() || new Date().toISOString(),
      });

      await htmlToPdfFile(html, filePath);
      await prisma.report.update({
        where: { id: report.id },
        data: { fileName: filename },
      });

      try {
        broadcast("report_pdf_ready", {
          projectId: report.projectId,
          reportId: report.id,
          fileName: filename,
          at: new Date().toISOString(),
        });
      } catch (e) {
        console.warn("SSE broadcast failed:", e);
      }
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    const readStream = fsSync.createReadStream(filePath);
    readStream.pipe(res);
    readStream.on("error", (err) => {
      console.error("Stream error:", err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: "Error leyendo archivo" });
      }
    });
  } catch (e) {
    console.error("downloadPdf error:", e);
    res.status(500).json({
      success: false,
      message: "Error descargando PDF",
    });
  }
};

exports.viewPdf = async (req, res) => {
  try {
    const report = await prisma.report.findUnique({
      where: { id: req.params.id },
    });

    if (!report) {
      return res.status(404).json({
        success: false,
        message: "Reporte no encontrado",
      });
    }

    const project = await ensureProjectRole(
      prisma,
      req,
      res,
      report.projectId,
      "VIEWER"
    );
    if (!project) return;

    const filename = report.fileName || `coverage_${report.projectId}_${report.id}.pdf`;
    const filePath = path.join(REPORTS_DIR, filename);

    // Generar PDF si no existe
    if (!fsSync.existsSync(filePath)) {
      await ensureDir(REPORTS_DIR);
      const html = renderCoverageHTML({
        project,
        metrics: report.reportData,
        generatedAt: report.createdAt?.toISOString() || new Date().toISOString(),
      });

      await htmlToPdfFile(html, filePath);
      await prisma.report.update({
        where: { id: report.id },
        data: { fileName: filename },
      });

      try {
        broadcast("report_pdf_ready", {
          projectId: report.projectId,
          reportId: report.id,
          fileName: filename,
          at: new Date().toISOString(),
        });
      } catch (e) {
        console.warn("SSE broadcast failed:", e);
      }
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);

    const readStream = fsSync.createReadStream(filePath);
    readStream.pipe(res);
    readStream.on("error", (err) => {
      console.error("Stream error:", err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: "Error leyendo archivo" });
      }
    });
  } catch (e) {
    console.error("viewPdf error:", e);
    res.status(500).json({
      success: false,
      message: "Error mostrando PDF",
    });
  }
};

exports.exportMatrixCsv = async (req, res) => {
  try {
    const { error, value } = projectQ.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const { projectId } = value;
    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    const [requirements, tests, links] = await Promise.all([
      prisma.requirement.findMany({
        where: { projectId, deletedAt: null },
        select: { id: true, code: true, title: true },
        orderBy: { code: "asc" },
      }),
      prisma.test.findMany({
        where: { projectId, deletedAt: null },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.traceability.findMany({
        where: { projectId },
        select: { requirementId: true, testId: true },
      }),
    ]);

    const testIndex = new Map();
    tests.forEach((t, i) => testIndex.set(t.id, i));

    const linkSet = new Set(
      links.map((l) => `${l.requirementId}|${l.testId}`)
    );

    const header = ["Requisito", ...tests.map((t) => t.name)];
    const rows = requirements.map((r) => {
      const coverage = Array(tests.length).fill("0");
      tests.forEach((t, i) => {
        if (linkSet.has(`${r.id}|${t.id}`)) {
          coverage[i] = "1";
        }
      });
      return [`${r.code} - ${r.title}`, ...coverage];
    });

    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [header, ...rows]
      .map((arr) => arr.map(esc).join(","))
      .join("\n");

    const timestamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="matrix_${projectId}_${timestamp}.csv"`
    );
    res.send("\uFEFF" + csv);
  } catch (e) {
    console.error("exportMatrixCsv error:", e);
    res.status(500).json({
      success: false,
      message: "Error exportando CSV",
    });
  }
};

exports.exportMatrixPdf = async (req, res) => {
  try {
    const { error, value } = projectQ.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const { projectId } = value;
    const project = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!project) return;

    const [requirements, tests, links] = await Promise.all([
      prisma.requirement.findMany({
        where: { projectId, deletedAt: null },
        select: { id: true, code: true, title: true },
        orderBy: { code: "asc" },
      }),
      prisma.test.findMany({
        where: { projectId, deletedAt: null },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.traceability.findMany({
        where: { projectId },
        select: { requirementId: true, testId: true },
      }),
    ]);

    const html = renderMatrixHTML({
      project,
      requirements,
      tests,
      links,
      generatedAt: new Date().toISOString(),
    });

    const buffer = await htmlToPdfBuffer(html);

    const inline = String(req.query.inline || "0") === "1";
    const timestamp = new Date().toISOString().slice(0, 10);
    const filename = `matrix_${projectId}_${timestamp}.pdf`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename="${filename}"`
    );
    res.send(buffer);
  } catch (e) {
    console.error("exportMatrixPdf error:", e);
    res.status(500).json({
      success: false,
      message: "Error exportando matriz PDF",
    });
  }
};

exports.coverageMetrics = async (req, res) => {
  try {
    const { error, value } = projectQ.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const project = await ensureProjectRole(
      prisma,
      req,
      res,
      value.projectId,
      "VIEWER"
    );
    if (!project) return;

    const metrics = await computeCoverage(value.projectId);

    return res.json({
      success: true,
      data: {
        project: { id: project.id, name: project.name },
        metrics,
      },
    });
  } catch (e) {
    console.error("coverageMetrics error:", e);
    return res.status(500).json({
      success: false,
      message: "Error obteniendo métricas",
    });
  }
};
