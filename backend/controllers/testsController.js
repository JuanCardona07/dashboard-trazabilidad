const { PrismaClient, ActivityAction, ActivityEntity } = require("@prisma/client");
const Joi = require("joi");
const prisma = new PrismaClient();

const { parseOrder } = require("../utils/pagination");
const { logActivity } = require("../utils/activity");
const { ensureProjectRole } = require("../utils/permissions");
const { toCsv, parseCsv } = require("../utils/csv");
const { broadcast } = require("../eventsHub");

// Schemas de validación
const createQ = Joi.object({
  projectId: Joi.string().required(),
  name: Joi.string().trim().min(2).max(255).required(),
  description: Joi.string().allow("", null).max(2000),
  testType: Joi.string()
    .valid("UNIT", "INTEGRATION", "E2E", "PERFORMANCE")
    .default("UNIT"),
  status: Joi.string()
    .valid("PENDING", "PASSED", "FAILED", "SKIPPED")
    .default("PENDING"),
  filePath: Joi.string().allow("", null).max(500),
});

const updateQ = Joi.object({
  name: Joi.string().trim().min(2).max(255),
  description: Joi.string().allow("", null).max(2000),
  testType: Joi.string().valid("UNIT", "INTEGRATION", "E2E", "PERFORMANCE"),
  status: Joi.string().valid("PENDING", "PASSED", "FAILED", "SKIPPED"),
  filePath: Joi.string().allow("", null).max(500),
});

const listQ = Joi.object({
  projectId: Joi.string().required(),
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(10),
  search: Joi.string().allow("", null),
  types: [Joi.string(), Joi.array().items(Joi.string())],
  statuses: [Joi.string(), Joi.array().items(Joi.string())],
  includeDeleted: Joi.boolean().default(false),
  sort: Joi.string().valid("createdAt", "updatedAt", "status", "testType", "name"),
  order: Joi.string().valid("asc", "desc"),
  format: Joi.string().valid("csv").insensitive(),
  columns: Joi.string().allow("", null),
});

const importQ = Joi.object({
  projectId: Joi.string().required(),
  mode: Joi.string().valid("create", "upsert", "skip-duplicates").default("skip-duplicates"),
});

const bulkUpdateQ = Joi.object({
  projectId: Joi.string().required(),
  items: Joi.array()
    .items(
      Joi.object({
        id: Joi.string().required(),
        name: Joi.string().trim().max(255),
        description: Joi.string().allow("", null).max(2000),
        testType: Joi.string().valid("UNIT", "INTEGRATION", "E2E", "PERFORMANCE"),
        status: Joi.string().valid("PENDING", "PASSED", "FAILED", "SKIPPED"),
        filePath: Joi.string().allow("", null).max(500),
      })
    )
    .required(),
});

const bulkDeleteQ = Joi.object({
  projectId: Joi.string().required(),
  ids: Joi.array().items(Joi.string()).required(),
  hard: Joi.boolean().default(false),
});

const DEFAULT_ORDER = [{ updatedAt: "desc" }];
const EXPORT_LIMIT = Number(process.env.EXPORT_LIMIT || 10000);

const TEST_COLUMNS = {
  name: { label: "Nombre", select: true },
  description: { label: "Descripción", select: true },
  testType: { label: "Tipo", select: true },
  status: { label: "Estado", select: true },
  filePath: { label: "Archivo", select: true },
  createdAt: { label: "Creado", select: true },
  updatedAt: { label: "Actualizado", select: true },
};

// Funciones auxiliares
const getArr = (v) =>
  !v ? undefined : Array.isArray(v) ? v : String(v).split(",").map((s) => s.trim()).filter(Boolean);

const normalizeType = (s) => {
  const up = String(s || "").trim().toUpperCase();
  return ["UNIT", "INTEGRATION", "E2E", "PERFORMANCE"].includes(up) ? up : undefined;
};

const normalizeStatus = (s) => {
  const up = String(s || "").trim().toUpperCase();
  return ["PENDING", "PASSED", "FAILED", "SKIPPED"].includes(up) ? up : undefined;
};

const resolveHeaders = (columnsParam) => {
  const all = Object.entries(TEST_COLUMNS).map(([key, v]) => ({ key, label: v.label }));
  if (!columnsParam) return all;

  const req = String(columnsParam).split(",").map((s) => s.trim()).filter(Boolean);
  const final = req.filter((k) => TEST_COLUMNS[k]).map((k) => ({ key: k, label: TEST_COLUMNS[k].label }));
  return final.length ? final : all;
};

exports.list = async (req, res) => {
  try {
    const { error, value } = listQ.validate(req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const {
      projectId, page, pageSize, search, types, statuses,
      includeDeleted, sort, order, format, columns,
    } = value;

    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    const orderBy = parseOrder(sort, order, ["createdAt", "updatedAt", "status", "testType", "name"]) || DEFAULT_ORDER;

    const where = {
      projectId,
      ...(includeDeleted ? {} : { deletedAt: null }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
          { filePath: { contains: search, mode: "insensitive" } },
        ],
      }),
      ...(getArr(types)?.length && { testType: { in: getArr(types) } }),
      ...(getArr(statuses)?.length && { status: { in: getArr(statuses) } }),
    };

    // Exportación CSV
    if ((format || "").toLowerCase() === "csv") {
      const headers = resolveHeaders(columns);
      const select = headers.reduce((acc, h) => ((acc[h.key] = true), acc), {});
      const rows = await prisma.test.findMany({ where, orderBy, take: EXPORT_LIMIT, select });
      const csv = toCsv(rows, headers);

      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="tests_${projectId}_${timestamp}.csv"`);

      try {
        await logActivity(prisma, {
          req, projectId,
          entityType: ActivityEntity.TEST,
          action: ActivityAction.EXPORT,
          message: `Export CSV de ${rows.length} pruebas`,
          meta: { count: rows.length, columns: headers.map((h) => h.key) },
        });
        broadcast("tests_exported", { projectId, count: rows.length });
      } catch (e) {
        console.warn("activity/sse export CSV:", e?.message || e);
      }

      return res.status(200).send(csv);
    }

    // Respuesta JSON paginada
    const [total, rows] = await Promise.all([
      prisma.test.count({ where }),
      prisma.test.findMany({
        where, orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true, name: true, description: true, testType: true,
          status: true, filePath: true,
          createdAt: true, updatedAt: true, deletedAt: true,
        },
      }),
    ]);

    return res.json({
      success: true,
      data: rows,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (e) {
    console.error("tests.list error:", e);
    return res.status(500).json({ success: false, message: "Error listando pruebas" });
  }
};

exports.getById = async (req, res) => {
  try {
    const test = await prisma.test.findUnique({
      where: { id: req.params.id },
      include: { project: { select: { createdById: true } } },
    });

    if (!test) {
      return res.status(404).json({ success: false, message: "Prueba no encontrada" });
    }

    const ok = await ensureProjectRole(prisma, req, res, test.projectId, "VIEWER");
    if (!ok) return;

    const { project, ...data } = test;
    return res.json({ success: true, data });
  } catch (e) {
    console.error("tests.getById error:", e);
    return res.status(500).json({ success: false, message: "Error obteniendo prueba" });
  }
};

exports.create = async (req, res) => {
  try {
    const { error, value } = createQ.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const ok = await ensureProjectRole(prisma, req, res, value.projectId, "CONTRIBUTOR");
    if (!ok) return;

    const item = await prisma.test.create({ data: value });

    try {
      await logActivity(prisma, {
        req, projectId: value.projectId,
        entityType: ActivityEntity.TEST,
        entityId: item.id,
        action: ActivityAction.CREATE,
        message: `Prueba creada: ${item.name}`,
      });
      broadcast("test_created", { projectId: value.projectId, id: item.id, name: item.name, status: item.status });

      if (item.status === "FAILED") {
        broadcast("test_failed", { projectId: item.projectId, id: item.id, name: item.name, at: new Date().toISOString() });
      }
    } catch (e) {
      console.warn("activity/sse create:", e?.message || e);
    }

    return res.status(201).json({ success: true, data: item });
  } catch (e) {
    console.error("tests.create error:", e);
    return res.status(500).json({ success: false, message: "Error creando prueba" });
  }
};

exports.update = async (req, res) => {
  try {
    const { error, value } = updateQ.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const current = await prisma.test.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, status: true, projectId: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Prueba no encontrada" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "CONTRIBUTOR");
    if (!ok) return;

    const item = await prisma.test.update({ where: { id: req.params.id }, data: value });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.TEST,
        entityId: current.id,
        action: ActivityAction.UPDATE,
        message: `Prueba actualizada: ${current.name}`,
        meta: value,
      });
      broadcast("test_updated", { projectId: current.projectId, id: current.id, name: current.name, changes: value, status: item.status });

      if (item.status === "FAILED" && current.status !== "FAILED") {
        broadcast("test_failed", { projectId: current.projectId, id: item.id, name: item.name, at: new Date().toISOString() });
      }
    } catch (e) {
      console.warn("activity/sse update:", e?.message || e);
    }

    return res.json({ success: true, data: item });
  } catch (e) {
    console.error("tests.update error:", e);
    return res.status(500).json({ success: false, message: "Error actualizando prueba" });
  }
};

exports.remove = async (req, res) => {
  try {
    const current = await prisma.test.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, projectId: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Prueba no encontrada" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "CONTRIBUTOR");
    if (!ok) return;

    await prisma.test.update({ where: { id: req.params.id }, data: { deletedAt: new Date() } });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.TEST,
        entityId: current.id,
        action: ActivityAction.DELETE,
        message: `Prueba eliminada (soft): ${current.name}`,
      });
      broadcast("test_deleted", { projectId: current.projectId, id: current.id, name: current.name, mode: "soft" });
    } catch (e) {
      console.warn("activity/sse remove:", e?.message || e);
    }

    return res.json({ success: true, message: "Prueba eliminada" });
  } catch (e) {
    console.error("tests.remove error:", e);
    return res.status(500).json({ success: false, message: "Error eliminando prueba" });
  }
};

exports.restore = async (req, res) => {
  try {
    const current = await prisma.test.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, projectId: true, deletedAt: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Prueba no encontrada" });
    }

    if (!current.deletedAt) {
      return res.status(400).json({ success: false, message: "La prueba no está eliminada" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "CONTRIBUTOR");
    if (!ok) return;

    const item = await prisma.test.update({ where: { id: req.params.id }, data: { deletedAt: null } });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.TEST,
        entityId: current.id,
        action: ActivityAction.UPDATE,
        message: `Prueba restaurada: ${current.name}`,
      });
      broadcast("test_restored", { projectId: current.projectId, id: current.id, name: current.name });
    } catch (e) {
      console.warn("activity/sse restore:", e?.message || e);
    }

    return res.json({ success: true, data: item });
  } catch (e) {
    console.error("tests.restore error:", e);
    return res.status(500).json({ success: false, message: "Error restaurando prueba" });
  }
};

exports.purge = async (req, res) => {
  try {
    const current = await prisma.test.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, projectId: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Prueba no encontrada" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "MAINTAINER");
    if (!ok) return;

    await prisma.test.delete({ where: { id: req.params.id } });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.TEST,
        entityId: current.id,
        action: ActivityAction.DELETE,
        message: `Prueba PURGADA (hard delete): ${current.name}`,
      });
      broadcast("test_purged", { projectId: current.projectId, id: current.id, name: current.name });
    } catch (e) {
      console.warn("activity/sse purge:", e?.message || e);
    }

    return res.json({ success: true, message: "Prueba purgada permanentemente" });
  } catch (e) {
    console.error("tests.purge error:", e);
    return res.status(500).json({ success: false, message: "Error purgando prueba" });
  }
};

exports.importCsv = async (req, res) => {
  try {
    const { error, value } = importQ.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const { projectId, mode } = value;
    const ok = await ensureProjectRole(prisma, req, res, projectId, "CONTRIBUTOR");
    if (!ok) return;

    if (!req.file) {
      return res.status(400).json({ success: false, message: "Archivo CSV requerido" });
    }

    const { headers, rows } = parseCsv(req.file.buffer.toString("utf8"));
    if (!rows.length) {
      return res.json({ success: true, processed: 0, created: 0, updated: 0, skipped: 0 });
    }

    const mapKey = (h) => {
      const k = String(h || "").trim();
      if (TEST_COLUMNS[k]) return k;
      const found = Object.entries(TEST_COLUMNS).find(([, v]) => v.label.toLowerCase() === k.toLowerCase());
      return found ? found[0] : null;
    };
    const normalizedHeaders = headers.map(mapKey);

    let created = 0, updated = 0, skipped = 0, processed = 0;

    for (const r of rows) {
      processed++;
      const payload = {};

      normalizedHeaders.forEach((key, idx) => {
        if (!key || key === "createdAt" || key === "updatedAt") return;
        const raw = r[headers[idx]];
        if (raw === undefined) return;

        if (key === "testType") payload.testType = normalizeType(raw) || "UNIT";
        else if (key === "status") payload.status = normalizeStatus(raw) || "PENDING";
        else payload[key] = raw || undefined;
      });

      if (!payload.name) {
        skipped++;
        continue;
      }

      const existing = await prisma.test.findFirst({
        where: { projectId, name: payload.name },
        select: { id: true },
      });

      if (!existing) {
        await prisma.test.create({ data: { ...payload, projectId } });
        created++;
      } else if (mode === "upsert") {
        await prisma.test.update({ where: { id: existing.id }, data: payload });
        updated++;
      } else {
        skipped++;
      }
    }

    try {
      await logActivity(prisma, {
        req, projectId,
        entityType: ActivityEntity.TEST,
        action: ActivityAction.IMPORT,
        message: `Import CSV: ${created} creadas, ${updated} actualizadas`,
        meta: { processed, created, updated, skipped, mode },
      });
      broadcast("tests_imported", { projectId, processed, created, updated, skipped, mode });
    } catch (e) {
      console.warn("activity/sse import:", e?.message || e);
    }

    return res.json({ success: true, processed, created, updated, skipped });
  } catch (e) {
    console.error("tests.importCsv error:", e);
    return res.status(500).json({ success: false, message: "Error importando CSV" });
  }
};

exports.bulkUpdate = async (req, res) => {
  try {
    const { error, value } = bulkUpdateQ.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const { projectId, items } = value;
    const ok = await ensureProjectRole(prisma, req, res, projectId, "CONTRIBUTOR");
    if (!ok) return;

    let updated = 0;
    for (const it of items) {
      const patch = {};
      if (it.name != null) patch.name = it.name;
      if (it.description != null) patch.description = it.description;
      if (it.filePath != null) patch.filePath = it.filePath;
      if (it.testType) patch.testType = normalizeType(it.testType) || it.testType;
      if (it.status) patch.status = normalizeStatus(it.status) || it.status;

      const t = await prisma.test.findFirst({
        where: { id: it.id, projectId },
        select: { id: true, name: true, status: true },
      });
      if (!t) continue;

      const saved = await prisma.test.update({ where: { id: t.id }, data: patch });
      updated++;

      try {
        await logActivity(prisma, {
          req, projectId,
          entityType: ActivityEntity.TEST,
          entityId: t.id,
          action: ActivityAction.UPDATE,
          message: `Bulk update: ${t.name || t.id}`,
          meta: patch,
        });

        if (saved.status === "FAILED" && t.status !== "FAILED") {
          broadcast("test_failed", { projectId, id: t.id, name: t.name, at: new Date().toISOString() });
        }
      } catch {}
    }

    if (updated > 0) {
      broadcast("tests_bulk_updated", { projectId, updated });
    }

    return res.json({ success: true, updated });
  } catch (e) {
    console.error("tests.bulkUpdate error:", e);
    return res.status(500).json({ success: false, message: "Error en bulk update" });
  }
};

exports.bulkDelete = async (req, res) => {
  try {
    const { error, value } = bulkDeleteQ.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const { projectId, ids, hard } = value;
    const requiredRole = hard ? "MAINTAINER" : "CONTRIBUTOR";
    const ok = await ensureProjectRole(prisma, req, res, projectId, requiredRole);
    if (!ok) return;

    let deleted = 0;
    for (const id of ids) {
      const t = await prisma.test.findFirst({
        where: { id, projectId },
        select: { id: true, name: true },
      });
      if (!t) continue;

      if (hard) {
        await prisma.test.delete({ where: { id: t.id } });
      } else {
        await prisma.test.update({ where: { id: t.id }, data: { deletedAt: new Date() } });
      }

      deleted++;

      try {
        await logActivity(prisma, {
          req, projectId,
          entityType: ActivityEntity.TEST,
          entityId: t.id,
          action: ActivityAction.DELETE,
          message: `${hard ? "PURGE" : "Soft-delete"} (bulk): ${t.name || t.id}`,
        });
      } catch {}
    }

    if (deleted > 0) {
      broadcast("tests_bulk_deleted", { projectId, deleted, mode: hard ? "hard" : "soft" });
    }

    return res.json({ success: true, deleted, mode: hard ? "hard" : "soft" });
  } catch (e) {
    console.error("tests.bulkDelete error:", e);
    return res.status(500).json({ success: false, message: "Error en bulk delete" });
  }
};
