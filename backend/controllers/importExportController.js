const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const { parse } = require("csv-parse/sync");
const multer = require("multer");
const { ensureProjectRole } = require("../utils/permissions");

// Configuración de multer
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Number(process.env.MAX_FILE_SIZE || 10_485_760),
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ["text/csv", "application/vnd.ms-excel"];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Solo se permiten archivos CSV"));
    }
  },
});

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

function normalizeHeader(h) {
  return String(h || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

exports.uploadMiddleware = upload.single("file");

exports.exportRequirements = async (req, res) => {
  try {
    const { projectId, columns } = req.query;
    if (!projectId) {
      return res
        .status(400)
        .json({ success: false, message: "projectId requerido" });
    }

    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    const cols = (
      columns || "code,title,description,priority,status,createdAt,updatedAt"
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const allowed = {
      code: "Código",
      title: "Título",
      description: "Descripción",
      priority: "Prioridad",
      status: "Estado",
      acceptanceCriteria: "Criterios de aceptación",
      createdAt: "Creado",
      updatedAt: "Actualizado",
    };

    const select = {};
    cols.forEach((c) => {
      if (allowed[c]) select[c] = true;
    });

    const rows = await prisma.requirement.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      select,
    });

    const headers = cols
      .filter((c) => allowed[c])
      .map((c) => ({ key: c, label: allowed[c] }));

    const csv = toCsv(rows, headers);
    const timestamp = new Date().toISOString().slice(0, 10);
    const fn = `requirements_${projectId}_${timestamp}.csv`;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fn}"`);
    return res.send(csv);
  } catch (e) {
    console.error("exportRequirements error:", e);
    return res
      .status(500)
      .json({ success: false, message: "Error exportando requisitos" });
  }
};

exports.exportTests = async (req, res) => {
  try {
    const { projectId, columns } = req.query;
    if (!projectId) {
      return res
        .status(400)
        .json({ success: false, message: "projectId requerido" });
    }

    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    const cols = (
      columns || "name,description,testType,status,createdAt,updatedAt"
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const allowed = {
      name: "Nombre",
      description: "Descripción",
      testType: "Tipo de prueba",
      status: "Estado",
      createdAt: "Creado",
      updatedAt: "Actualizado",
    };

    const select = {};
    cols.forEach((c) => {
      if (allowed[c]) select[c] = true;
    });

    const rows = await prisma.test.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      select,
    });

    const headers = cols
      .filter((c) => allowed[c])
      .map((c) => ({ key: c, label: allowed[c] }));

    const csv = toCsv(rows, headers);
    const timestamp = new Date().toISOString().slice(0, 10);
    const fn = `tests_${projectId}_${timestamp}.csv`;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fn}"`);
    return res.send(csv);
  } catch (e) {
    console.error("exportTests error:", e);
    return res
      .status(500)
      .json({ success: false, message: "Error exportando pruebas" });
  }
};

exports.importRequirements = async (req, res) => {
  try {
    const { projectId, mode = "skip-duplicates" } = req.body;
    if (!projectId) {
      return res
        .status(400)
        .json({ success: false, message: "projectId requerido" });
    }

    const ok = await ensureProjectRole(
      prisma,
      req,
      res,
      projectId,
      "CONTRIBUTOR"
    );
    if (!ok) return;

    if (!req.file?.buffer) {
      return res
        .status(400)
        .json({ success: false, message: "Archivo CSV requerido" });
    }

    const text = req.file.buffer.toString("utf8");
    let records;
    try {
      records = parse(text, {
        bom: true,
        columns: (h) => h.map(normalizeHeader),
        skip_empty_lines: true,
        trim: true,
      });
    } catch (e) {
      return res
        .status(400)
        .json({ success: false, message: "CSV inválido: " + e.message });
    }

    const allowedCols = new Set([
      "code",
      "title",
      "description",
      "priority",
      "status",
      "acceptancecriteria",
    ]);

    let created = 0,
      updated = 0,
      skipped = 0,
      errors = [];

    for (let i = 0; i < records.length; i++) {
      const raw = records[i] || {};
      const keys = Object.keys(raw).filter((k) => raw[k] !== null && raw[k] !== "");
      const valid = keys.every((k) => allowedCols.has(k));

      if (!valid) {
        const invalidCols = keys.filter((k) => !allowedCols.has(k));
        errors.push({
          row: i + 2,
          error: `Columnas inválidas: ${invalidCols.join(", ")}`,
        });
        continue;
      }

      const code = String(raw.code || "").trim();
      const title = String(raw.title || "").trim();

      if (!code || !title) {
        errors.push({
          row: i + 2,
          error: "Los campos 'code' y 'title' son requeridos",
        });
        continue;
      }

      const data = {
        projectId,
        code,
        title,
        description: raw.description?.trim() || null,
        priority: (raw.priority || "MEDIUM").toUpperCase(),
        status: (raw.status || "DRAFT").toUpperCase(),
        acceptanceCriteria: raw.acceptancecriteria?.trim() || null,
      };

      try {
        if (mode === "create") {
          await prisma.requirement.create({ data });
          created++;
        } else if (mode === "skip-duplicates") {
          const exists = await prisma.requirement.findUnique({
            where: { projectId_code: { projectId, code } },
            select: { id: true },
          });
          if (exists) {
            skipped++;
          } else {
            await prisma.requirement.create({ data });
            created++;
          }
        } else if (mode === "upsert") {
          const result = await prisma.requirement.upsert({
            where: { projectId_code: { projectId, code } },
            create: data,
            update: {
              title: data.title,
              description: data.description,
              priority: data.priority,
              status: data.status,
              acceptanceCriteria: data.acceptanceCriteria,
            },
          });

          if (result.createdAt.getTime() === result.updatedAt.getTime()) {
            created++;
          } else {
            updated++;
          }
        } else {
          errors.push({ row: i + 2, error: "Modo de importación inválido" });
        }
      } catch (e) {
        errors.push({
          row: i + 2,
          error: e?.message || "Error procesando fila",
        });
      }
    }

    res.json({
      success: true,
      summary: { created, updated, skipped, errors, total: records.length },
    });
  } catch (e) {
    console.error("importRequirements error:", e);
    res
      .status(500)
      .json({ success: false, message: "Error importando requisitos" });
  }
};

exports.importTests = async (req, res) => {
  try {
    const { projectId, mode = "skip-duplicates" } = req.body;
    if (!projectId) {
      return res
        .status(400)
        .json({ success: false, message: "projectId requerido" });
    }

    const ok = await ensureProjectRole(
      prisma,
      req,
      res,
      projectId,
      "CONTRIBUTOR"
    );
    if (!ok) return;

    if (!req.file?.buffer) {
      return res
        .status(400)
        .json({ success: false, message: "Archivo CSV requerido" });
    }

    const text = req.file.buffer.toString("utf8");
    let records;
    try {
      records = parse(text, {
        bom: true,
        columns: (h) => h.map(normalizeHeader),
        skip_empty_lines: true,
        trim: true,
      });
    } catch (e) {
      return res
        .status(400)
        .json({ success: false, message: "CSV inválido: " + e.message });
    }

    const allowedCols = new Set(["name", "description", "testtype", "status"]);

    let created = 0,
      updated = 0,
      skipped = 0,
      errors = [];

    for (let i = 0; i < records.length; i++) {
      const raw = records[i] || {};
      const keys = Object.keys(raw).filter((k) => raw[k] !== null && raw[k] !== "");
      const valid = keys.every((k) => allowedCols.has(k));

      if (!valid) {
        const invalidCols = keys.filter((k) => !allowedCols.has(k));
        errors.push({
          row: i + 2,
          error: `Columnas inválidas: ${invalidCols.join(", ")}`,
        });
        continue;
      }

      const name = String(raw.name || "").trim();
      if (!name) {
        errors.push({
          row: i + 2,
          error: "El campo 'name' es requerido",
        });
        continue;
      }

      const data = {
        projectId,
        name,
        description: raw.description?.trim() || null,
        testType: (raw.testtype || "UNIT").toUpperCase(),
        status: (raw.status || "PENDING").toUpperCase(),
      };

      try {
        if (mode === "create") {
          await prisma.test.create({ data });
          created++;
        } else if (mode === "skip-duplicates") {
          const exists = await prisma.test.findFirst({
            where: { projectId, name },
            select: { id: true },
          });
          if (exists) {
            skipped++;
          } else {
            await prisma.test.create({ data });
            created++;
          }
        } else if (mode === "upsert") {
          const exists = await prisma.test.findFirst({
            where: { projectId, name },
            select: { id: true },
          });
          if (exists) {
            await prisma.test.update({
              where: { id: exists.id },
              data,
            });
            updated++;
          } else {
            await prisma.test.create({ data });
            created++;
          }
        } else {
          errors.push({ row: i + 2, error: "Modo de importación inválido" });
        }
      } catch (e) {
        errors.push({
          row: i + 2,
          error: e?.message || "Error procesando fila",
        });
      }
    }

    res.json({
      success: true,
      summary: { created, updated, skipped, errors, total: records.length },
    });
  } catch (e) {
    console.error("importTests error:", e);
    res.status(500).json({ success: false, message: "Error importando pruebas" });
  }
};

exports.templateRequirements = (req, res) => {
  const csv = toCsv(
    [
      {
        code: "REQ-001",
        title: "Título de ejemplo",
        description: "Descripción detallada",
        priority: "MEDIUM",
        status: "DRAFT",
        acceptanceCriteria: "Criterios de aceptación",
      },
    ],
    [
      { key: "code", label: "code" },
      { key: "title", label: "title" },
      { key: "description", label: "description" },
      { key: "priority", label: "priority" },
      { key: "status", label: "status" },
      { key: "acceptanceCriteria", label: "acceptanceCriteria" },
    ]
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="requirements_template.csv"'
  );
  res.send(csv);
};

exports.templateTests = (req, res) => {
  const csv = toCsv(
    [
      {
        name: "Prueba de ejemplo",
        description: "Descripción de la prueba",
        testType: "UNIT",
        status: "PENDING",
      },
    ],
    [
      { key: "name", label: "name" },
      { key: "description", label: "description" },
      { key: "testType", label: "testType" },
      { key: "status", label: "status" },
    ]
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="tests_template.csv"'
  );
  res.send(csv);
};
