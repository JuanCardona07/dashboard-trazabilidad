const Joi = require("joi");

let prisma;
try {
  prisma = require("../prismaClient");
} catch {
  const { PrismaClient } = require("@prisma/client");
  prisma = new PrismaClient();
}

const { broadcast } = require("../eventsHub");

const linkSchema = Joi.object({
  projectId: Joi.string().required(),
  requirementId: Joi.string().required(),
  testId: Joi.string().required(),
  notes: Joi.string().allow("", null),
  coveragePercentage: Joi.number().min(0).max(100),
});

const unlinkPairSchema = Joi.object({
  requirementId: Joi.string().required(),
  testId: Joi.string().required(),
});

const EXPORT_LIMIT = Number(process.env.EXPORT_LIMIT || 10000);

async function ensureProjectRole(req, res, projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, createdById: true },
  });
  if (!project) {
    res.status(404).json({ success: false, message: "Proyecto no encontrado" });
    return null;
  }
  if (project.createdById !== req.user.userId && req.user.role !== "ADMIN") {
    res.status(403).json({ success: false, message: "Acceso denegado" });
    return null;
  }
  return project;
}

function toCsv(rows, headers) {
  const esc = (v) => {
    if (v == null) return "";
    const s =
      typeof v === "string"
        ? v
        : v instanceof Date
        ? v.toISOString()
        : String(v);
    const needsQuotes = /[",\n;]/.test(s);
    const doubled = s.replace(/"/g, '""');
    return needsQuotes ? `"${doubled}"` : doubled;
  };
  const head = headers.map((h) => esc(h.label)).join(",");
  const body = rows
    .map((r) => headers.map((h) => esc(r[h.key])).join(","))
    .join("\n");
  return "\uFEFF" + head + "\n" + body + "\n";
}

function parseCsvToObjects(bufOrStr) {
  let text = Buffer.isBuffer(bufOrStr)
    ? bufOrStr.toString("utf8")
    : String(bufOrStr || "");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const firstLine = text.split(/\r?\n/)[0] || "";
  const delim =
    (firstLine.match(/;/g)?.length || 0) > (firstLine.match(/,/g)?.length || 0)
      ? ";"
      : ",";

  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const parseLine = (line) => {
    const out = [];
    let cur = "";
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQ = false;
          }
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') {
          inQ = true;
        } else if (ch === delim) {
          out.push(cur);
          cur = "";
        } else {
          cur += ch;
        }
      }
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };

  const headers = parseLine(lines[0]).map((h) => h.replace(/\s+/g, ""));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    if (cols.every((c) => c === "")) continue;
    const obj = {};
    for (let j = 0; j < headers.length; j++) obj[headers[j]] = cols[j] ?? "";
    rows.push(obj);
  }
  return rows;
}

async function link(req, res) {
  try {
    const { error, value } = linkSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "Datos inválidos",
        errors: error.details.map((d) => d.message),
      });
    }

    const { projectId, requirementId, testId, notes, coveragePercentage } =
      value;
    const ok = await ensureProjectRole(req, res, projectId);
    if (!ok) return;

    // Validar que Requirement y Test existen y pertenecen al mismo proyecto.
    const [reqq, test] = await Promise.all([
      prisma.requirement.findUnique({
        where: { id: requirementId },
        select: { id: true, projectId: true, code: true, title: true },
      }),
      prisma.test.findUnique({
        where: { id: testId },
        select: { id: true, projectId: true, name: true, status: true },
      }),
    ]);
    if (!reqq)
      return res
        .status(404)
        .json({ success: false, message: "Requisito no encontrado" });
    if (!test)
      return res
        .status(404)
        .json({ success: false, message: "Prueba no encontrada" });
    if (reqq.projectId !== projectId || test.projectId !== projectId) {
      return res.status(400).json({
        success: false,
        message: "Requirement y Test deben pertenecer al mismo projectId",
      });
    }

    try {
      const created = await prisma.traceability.create({
        data: {
          projectId,
          requirementId,
          testId,
          notes: notes || null,
          coveragePercentage:
            typeof coveragePercentage === "number" ? coveragePercentage : 0,
        },
        include: {
          requirement: { select: { id: true, code: true, title: true } },
          test: { select: { id: true, name: true, status: true } },
        },
      });

      // SSE
      try {
        broadcast("trace_link_created", {
          projectId,
          id: created.id,
          requirementId,
          testId,
          coveragePercentage: created.coveragePercentage ?? 0,
        });
        broadcast("traceability_linked", {
          projectId,
          requirementId,
          testId,
          at: new Date().toISOString(),
        });
      } catch {}

      return res.status(201).json({ success: true, data: created });
    } catch (e) {
      if (e.code === "P2002") {
        return res.status(409).json({
          success: false,
          message: "El enlace ya existe para ese Requirement y Test",
        });
      }
      throw e;
    }
  } catch (e) {
    console.error("Error link traceability:", e);
    res.status(500).json({
      success: false,
      message: "Error creando enlace de trazabilidad",
    });
  }
}

async function listByProject(req, res) {
  try {
    const { projectId, format } = req.query;
    if (!projectId) {
      return res
        .status(400)
        .json({ success: false, message: "projectId requerido" });
    }
    const ok = await ensureProjectRole(req, res, projectId);
    if (!ok) return;

    const links = await prisma.traceability.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      include: {
        requirement: { select: { id: true, code: true, title: true } },
        test: { select: { id: true, name: true, status: true } },
      },
      take: (format || "").toLowerCase() === "csv" ? EXPORT_LIMIT : undefined,
    });

    if ((format || "").toLowerCase() === "csv") {
      const rows = links.map((l) => ({
        requirementCode: l.requirement?.code || "",
        requirementTitle: l.requirement?.title || "",
        testName: l.test?.name || "",
        testStatus: l.test?.status || "",
        coveragePercentage: l.coveragePercentage ?? 0,
        notes: l.notes || "",
        createdAt: l.createdAt,
        updatedAt: l.updatedAt,
      }));

      const csv = toCsv(rows, [
        { key: "requirementCode", label: "Código requisito" },
        { key: "requirementTitle", label: "Título requisito" },
        { key: "testName", label: "Nombre prueba" },
        { key: "testStatus", label: "Estado prueba" },
        { key: "coveragePercentage", label: "Cobertura (%)" },
        { key: "notes", label: "Notas" },
        { key: "createdAt", label: "Creado" },
        { key: "updatedAt", label: "Actualizado" },
      ]);

      const fn = `traceability_${projectId}_${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fn}"`);
      return res.send(csv);
    }

    res.json({ success: true, data: links });
  } catch (e) {
    console.error("Error listByProject:", e);
    res.status(500).json({
      success: false,
      message: "Error listando enlaces de trazabilidad",
    });
  }
}

async function listForRequirement(req, res) {
  try {
    const { requirementId } = req.params;
    const reqq = await prisma.requirement.findUnique({
      where: { id: requirementId },
      include: { project: { select: { id: true, createdById: true } } },
    });
    if (!reqq)
      return res
        .status(404)
        .json({ success: false, message: "Requisito no encontrado" });

    const ok = await ensureProjectRole(req, res, reqq.project.id);
    if (!ok) return;

    const links = await prisma.traceability.findMany({
      where: { requirementId },
      include: { test: { select: { id: true, name: true, status: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: links });
  } catch {
    res.status(500).json({
      success: false,
      message: "Error listando enlaces por requisito",
    });
  }
}

async function listForTest(req, res) {
  try {
    const { testId } = req.params;
    const test = await prisma.test.findUnique({
      where: { id: testId },
      include: { project: { select: { id: true, createdById: true } } },
    });
    if (!test)
      return res
        .status(404)
        .json({ success: false, message: "Prueba no encontrada" });

    const ok = await ensureProjectRole(req, res, test.project.id);
    if (!ok) return;

    const links = await prisma.traceability.findMany({
      where: { testId },
      include: {
        requirement: { select: { id: true, code: true, title: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, data: links });
  } catch {
    res
      .status(500)
      .json({ success: false, message: "Error listando enlaces por prueba" });
  }
}

async function importCsv(req, res) {
  try {
    const projectId = req.body?.projectId;
    if (!projectId) {
      return res
        .status(400)
        .json({ success: false, message: "projectId requerido" });
    }
    const ok = await ensureProjectRole(req, res, projectId);
    if (!ok) return;

    if (!req.file || !req.file.buffer || req.file.size === 0) {
      return res
        .status(400)
        .json({ success: false, message: "Archivo CSV requerido" });
    }

    const rows = parseCsvToObjects(req.file.buffer);
    if (!rows.length) {
      return res.status(400).json({ success: false, message: "CSV vacío" });
    }

    const norm = (s) => (s || "").toString().trim();
    const col = (r, names) => {
      for (const n of names) {
        const k = Object.keys(r).find(
          (kk) => kk.toLowerCase() === n.toLowerCase()
        );
        if (k) return norm(r[k]);
      }
      return "";
    };

    const hasReqIdOrCode =
      Object.keys(rows[0]).some((k) => k.toLowerCase() === "requirementid") ||
      Object.keys(rows[0]).some((k) => k.toLowerCase() === "requirementcode");
    const hasTestIdOrName =
      Object.keys(rows[0]).some((k) => k.toLowerCase() === "testid") ||
      Object.keys(rows[0]).some((k) => k.toLowerCase() === "testname");

    if (!hasReqIdOrCode || !hasTestIdOrName) {
      return res.status(400).json({
        success: false,
        message:
          "CSV debe incluir columnas de identificación: requirementId o requirementCode, y testId o testName",
      });
    }

    const [reqs, tests] = await Promise.all([
      prisma.requirement.findMany({
        where: { projectId },
        select: { id: true, code: true },
      }),
      prisma.test.findMany({
        where: { projectId },
        select: { id: true, name: true, status: true },
      }),
    ]);

    const reqById = new Map(reqs.map((r) => [r.id, r]));
    const reqByCode = new Map(reqs.map((r) => [r.code, r]));
    const testById = new Map(tests.map((t) => [t.id, t]));
    const testByName = new Map(tests.map((t) => [t.name, t]));

    const pairSeen = new Set();
    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    let invalid = 0;

    const overrideByTestStatus =
      String(req.query.override || "true").toLowerCase() !== "false";

    for (const r of rows) {
      const requirementIdRaw = col(r, ["requirementId"]);
      const requirementCodeRaw = col(r, ["requirementCode"]);
      const testIdRaw = col(r, ["testId"]);
      const testNameRaw = col(r, ["testName"]);
      const notes = col(r, ["notes", "nota", "observaciones"]);

      let requirement;
      if (requirementIdRaw && reqById.get(requirementIdRaw)) {
        requirement = reqById.get(requirementIdRaw);
      } else if (requirementCodeRaw && reqByCode.get(requirementCodeRaw)) {
        requirement = reqByCode.get(requirementCodeRaw);
      }

      let test;
      if (testIdRaw && testById.get(testIdRaw)) {
        test = testById.get(testIdRaw);
      } else if (testNameRaw && testByName.get(testNameRaw)) {
        test = testByName.get(testNameRaw);
      }

      if (!requirement || !test) {
        invalid++;
        continue;
      }

      const pairKey = `${requirement.id}|${test.id}`;
      if (pairSeen.has(pairKey)) {
        skipped++;
        continue;
      }
      pairSeen.add(pairKey);

      const covCsv = col(r, ["coveragePercentage", "coverage", "porcentaje"]);
      let coveragePercentage = Number.isFinite(Number(covCsv))
        ? Math.max(0, Math.min(100, Number(covCsv)))
        : 0;

      if (overrideByTestStatus) {
        coveragePercentage =
          test.status === "PASSED" ? 100 : test.status === "FAILED" ? 0 : 0;
      }

      const existing = await prisma.traceability.findUnique({
        where: {
          requirementId_testId: {
            requirementId: requirement.id,
            testId: test.id,
          },
        },
        select: { id: true },
      });

      if (existing) {
        await prisma.traceability.update({
          where: {
            requirementId_testId: {
              requirementId: requirement.id,
              testId: test.id,
            },
          },
          data: { notes: notes || null, coveragePercentage, projectId },
        });
        updated++;
      } else {
        await prisma.traceability.create({
          data: {
            projectId,
            requirementId: requirement.id,
            testId: test.id,
            notes: notes || null,
            coveragePercentage,
          },
        });
        inserted++;
      }
    }

    try {
      broadcast("trace_links_imported", {
        projectId,
        inserted,
        updated,
        skipped,
        invalid,
      });
    } catch {}

    return res.status(201).json({
      success: true,
      projectId,
      inserted,
      updated,
      skipped,
      invalid,
      message: "Importación procesada",
    });
  } catch (e) {
    console.error("importCsv error:", e);
    return res
      .status(500)
      .json({ success: false, message: "Error importando CSV" });
  }
}

async function unlinkById(req, res) {
  try {
    const { id } = req.params;
    const link = await prisma.traceability.findUnique({
      where: { id },
      select: { id: true, projectId: true, requirementId: true, testId: true },
    });
    if (!link)
      return res
        .status(404)
        .json({ success: false, message: "Enlace no encontrado" });

    const ok = await ensureProjectRole(req, res, link.projectId);
    if (!ok) return;

    await prisma.traceability.delete({ where: { id } });

    // SSE
    try {
      broadcast("trace_link_deleted", {
        projectId: link.projectId,
        id,
        requirementId: link.requirementId,
        testId: link.testId,
        mode: "by_id",
      });
      broadcast("traceability_unlinked", {
        projectId: link.projectId,
        requirementId: link.requirementId,
        testId: link.testId,
        at: new Date().toISOString(),
      });
    } catch {}

    res.json({ success: true });
  } catch (e) {
    console.error("unlinkById error:", e);
    res
      .status(500)
      .json({ success: false, message: "Error eliminando enlace" });
  }
}

async function unlinkByPair(req, res) {
  try {
    const { error, value } = unlinkPairSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "Datos inválidos",
        errors: error.details.map((d) => d.message),
      });
    }
    const { requirementId, testId } = value;

    const reqq = await prisma.requirement.findUnique({
      where: { id: requirementId },
      select: { id: true, projectId: true },
    });
    if (!reqq)
      return res
        .status(404)
        .json({ success: false, message: "Requisito no encontrado" });

    const ok = await ensureProjectRole(req, res, reqq.projectId);
    if (!ok) return;

    const result = await prisma.traceability.deleteMany({
      where: { requirementId, testId },
    });
    if (result.count === 0)
      return res
        .status(404)
        .json({ success: false, message: "Enlace no encontrado" });

    // SSE
    try {
      broadcast("trace_links_deleted", {
        projectId: reqq.projectId,
        requirementId,
        testId,
        count: result.count,
        mode: "by_pair",
      });
      broadcast("traceability_unlinked", {
        projectId: reqq.projectId,
        requirementId,
        testId,
        at: new Date().toISOString(),
      });
    } catch {}

    return res.status(204).send();
  } catch (e) {
    console.error("unlinkByPair error:", e);
    res
      .status(500)
      .json({ success: false, message: "Error eliminando enlace (par)" });
  }
}

async function matrixByProject(req, res) {
  try {
    const { projectId } = req.query;
    if (!projectId) {
      return res
        .status(400)
        .json({ success: false, message: "projectId requerido" });
    }
    const ok = await ensureProjectRole(req, res, projectId);
    if (!ok) return;

    const [requirements, tests, links] = await Promise.all([
      prisma.requirement.findMany({
        where: { projectId },
        select: { id: true, code: true, title: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.test.findMany({
        where: { projectId },
        select: { id: true, name: true, status: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.traceability.findMany({
        where: { projectId },
        select: { requirementId: true, testId: true },
      }),
    ]);

    const testIndex = {};
    tests.forEach((t, i) => (testIndex[t.id] = i));

    const rows = requirements.map((r) => {
      const coverage = Array(tests.length).fill(0);
      for (const l of links) {
        if (l.requirementId === r.id) {
          const idx = testIndex[l.testId];
          if (idx !== undefined) coverage[idx] = 1;
        }
      }
      return {
        requirement: { id: r.id, code: r.code, title: r.title },
        coverage,
      };
    });

    return res.json({
      success: true,
      data: {
        headers: tests.map((t) => ({
          id: t.id,
          name: t.name,
          status: t.status,
        })),
        rows,
      },
    });
  } catch (e) {
    console.error("Error matrixByProject:", e);
    res
      .status(500)
      .json({ success: false, message: "Error calculando matriz" });
  }
}

module.exports = {
  link,
  listByProject,
  listForRequirement,
  listForTest,
  unlinkById,
  unlinkByPair,
  matrixByProject,
  importCsv,
};
