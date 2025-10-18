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
  code: Joi.string().trim().min(1).max(50).required(),
  title: Joi.string().trim().min(2).max(255).required(),
  description: Joi.string().allow("", null).max(2000),
  priority: Joi.string()
    .valid("LOW", "MEDIUM", "HIGH", "CRITICAL")
    .default("MEDIUM"),
  status: Joi.string()
    .valid("DRAFT", "APPROVED", "IMPLEMENTED", "TESTED")
    .default("DRAFT"),
  acceptanceCriteria: Joi.string().allow("", null).max(2000),
});

const updateQ = Joi.object({
  code: Joi.string().trim().min(1).max(50),
  title: Joi.string().trim().min(2).max(255),
  description: Joi.string().allow("", null).max(2000),
  priority: Joi.string().valid("LOW", "MEDIUM", "HIGH", "CRITICAL"),
  status: Joi.string().valid("DRAFT", "APPROVED", "IMPLEMENTED", "TESTED"),
  acceptanceCriteria: Joi.string().allow("", null).max(2000),
});

const listQ = Joi.object({
  projectId: Joi.string().required(),
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(10),
  search: Joi.string().allow("", null),
  priorities: [Joi.string(), Joi.array().items(Joi.string())],
  statuses: [Joi.string(), Joi.array().items(Joi.string())],
  createdFrom: Joi.date().iso(),
  createdTo: Joi.date().iso(),
  updatedFrom: Joi.date().iso(),
  updatedTo: Joi.date().iso(),
  includeDeleted: Joi.boolean().default(false),
  sort: Joi.string().valid("createdAt", "updatedAt", "priority", "status", "code", "title"),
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
        code: Joi.string().trim().max(50),
        title: Joi.string().trim().max(255),
        description: Joi.string().allow("", null).max(2000),
        priority: Joi.string().valid("LOW", "MEDIUM", "HIGH", "CRITICAL"),
        status: Joi.string().valid("DRAFT", "APPROVED", "IMPLEMENTED", "TESTED"),
        acceptanceCriteria: Joi.string().allow("", null).max(2000),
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

const REQ_COLUMNS = {
  code: { label: "Código", select: true },
  title: { label: "Título", select: true },
  description: { label: "Descripción", select: true },
  priority: { label: "Prioridad", select: true },
  status: { label: "Estado", select: true },
  acceptanceCriteria: { label: "Criterios de Aceptación", select: true },
  createdAt: { label: "Creado", select: true },
  updatedAt: { label: "Actualizado", select: true },
};

// Funciones auxiliares
const getArr = (v) =>
  !v ? undefined : Array.isArray(v) ? v : String(v).split(",").map((s) => s.trim()).filter(Boolean);

const normalizePriority = (s) => {
  const up = String(s || "").trim().toUpperCase();
  return ["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(up) ? up : undefined;
};

const normalizeStatus = (s) => {
  const up = String(s || "").trim().toUpperCase();
  return ["DRAFT", "APPROVED", "IMPLEMENTED", "TESTED"].includes(up) ? up : undefined;
};

const resolveReqHeaders = (columnsParam) => {
  const all = Object.entries(REQ_COLUMNS).map(([key, v]) => ({ key, label: v.label }));
  if (!columnsParam) return all;

  const req = String(columnsParam).split(",").map((s) => s.trim()).filter(Boolean);
  const final = req.filter((k) => REQ_COLUMNS[k]).map((k) => ({ key: k, label: REQ_COLUMNS[k].label }));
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
      projectId, page, pageSize, search, priorities, statuses,
      createdFrom, createdTo, updatedFrom, updatedTo,
      sort, order, format, includeDeleted, columns,
    } = value;

    const ok = await ensureProjectRole(prisma, req, res, projectId, "VIEWER");
    if (!ok) return;

    const orderBy = parseOrder(sort, order, ["createdAt", "updatedAt", "priority", "status", "code", "title"]) || DEFAULT_ORDER;

    const where = {
      projectId,
      ...(includeDeleted ? {} : { deletedAt: null }),
      ...(search && {
        OR: [
          { code: { contains: search, mode: "insensitive" } },
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      }),
      ...(getArr(priorities)?.length && { priority: { in: getArr(priorities) } }),
      ...(getArr(statuses)?.length && { status: { in: getArr(statuses) } }),
      ...(createdFrom || createdTo ? {
        createdAt: {
          ...(createdFrom && { gte: new Date(createdFrom) }),
          ...(createdTo && { lte: new Date(createdTo) }),
        },
      } : {}),
      ...(updatedFrom || updatedTo ? {
        updatedAt: {
          ...(updatedFrom && { gte: new Date(updatedFrom) }),
          ...(updatedTo && { lte: new Date(updatedTo) }),
        },
      } : {}),
    };

    // Exportación CSV
    if ((format || "").toLowerCase() === "csv") {
      const headers = resolveReqHeaders(columns);
      const select = headers.reduce((acc, h) => ((acc[h.key] = true), acc), {});
      const rows = await prisma.requirement.findMany({ where, orderBy, take: EXPORT_LIMIT, select });
      const csv = toCsv(rows, headers);

      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="requirements_${projectId}_${timestamp}.csv"`);

      try {
        await logActivity(prisma, {
          req, projectId,
          entityType: ActivityEntity.REQUIREMENT,
          action: ActivityAction.EXPORT,
          message: `Export CSV de ${rows.length} requisitos`,
          meta: { count: rows.length, columns: headers.map((h) => h.key) },
        });
        broadcast("requirements_exported", { projectId, count: rows.length });
      } catch (e) {
        console.warn("activity/sse export CSV:", e?.message || e);
      }

      return res.status(200).send(csv);
    }

    // Respuesta JSON paginada
    const [total, rows] = await Promise.all([
      prisma.requirement.count({ where }),
      prisma.requirement.findMany({
        where, orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true, code: true, title: true, description: true,
          priority: true, status: true, acceptanceCriteria: true,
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
    console.error("requirements.list error:", e);
    return res.status(500).json({ success: false, message: "Error listando requisitos" });
  }
};

exports.getById = async (req, res) => {
  try {
    const requirement = await prisma.requirement.findUnique({
      where: { id: req.params.id },
      include: { project: { select: { createdById: true } } },
    });

    if (!requirement) {
      return res.status(404).json({ success: false, message: "Requisito no encontrado" });
    }

    const ok = await ensureProjectRole(prisma, req, res, requirement.projectId, "VIEWER");
    if (!ok) return;

    const { project, ...data } = requirement;
    return res.json({ success: true, data });
  } catch (e) {
    console.error("requirements.getById error:", e);
    return res.status(500).json({ success: false, message: "Error obteniendo requisito" });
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

    const item = await prisma.requirement.create({ data: value });

    try {
      await logActivity(prisma, {
        req, projectId: value.projectId,
        entityType: ActivityEntity.REQUIREMENT,
        entityId: item.id,
        action: ActivityAction.CREATE,
        message: `Requisito creado: ${item.code} — ${item.title}`,
      });
      broadcast("requirement_created", { projectId: value.projectId, id: item.id, code: item.code, title: item.title });

      if (item.priority === "CRITICAL") {
        broadcast("requirement_critical", { projectId: item.projectId, id: item.id, code: item.code, title: item.title });
      }
    } catch (e) {
      console.warn("activity/sse create:", e?.message || e);
    }

    return res.status(201).json({ success: true, data: item });
  } catch (e) {
    console.error("requirements.create error:", e);
    return res.status(500).json({ success: false, message: "Error creando requisito" });
  }
};

exports.update = async (req, res) => {
  try {
    const { error, value } = updateQ.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const current = await prisma.requirement.findUnique({
      where: { id: req.params.id },
      select: { id: true, code: true, title: true, priority: true, projectId: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Requisito no encontrado" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "CONTRIBUTOR");
    if (!ok) return;

    const item = await prisma.requirement.update({ where: { id: req.params.id }, data: value });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.REQUIREMENT,
        entityId: current.id,
        action: ActivityAction.UPDATE,
        message: `Requisito actualizado: ${current.code}`,
        meta: value,
      });
      broadcast("requirement_updated", { projectId: current.projectId, id: current.id, code: current.code, changes: value });

      if (value.priority === "CRITICAL" || (current.priority !== "CRITICAL" && item.priority === "CRITICAL")) {
        broadcast("requirement_critical", { projectId: current.projectId, id: current.id, code: current.code, title: current.title });
      }
    } catch (e) {
      console.warn("activity/sse update:", e?.message || e);
    }

    return res.json({ success: true, data: item });
  } catch (e) {
    console.error("requirements.update error:", e);
    return res.status(500).json({ success: false, message: "Error actualizando requisito" });
  }
};

exports.remove = async (req, res) => {
  try {
    const current = await prisma.requirement.findUnique({
      where: { id: req.params.id },
      select: { id: true, code: true, projectId: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Requisito no encontrado" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "CONTRIBUTOR");
    if (!ok) return;

    await prisma.requirement.update({ where: { id: req.params.id }, data: { deletedAt: new Date() } });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.REQUIREMENT,
        entityId: current.id,
        action: ActivityAction.DELETE,
        message: `Requisito eliminado (soft): ${current.code}`,
      });
      broadcast("requirement_deleted", { projectId: current.projectId, id: current.id, code: current.code, mode: "soft" });
    } catch (e) {
      console.warn("activity/sse remove:", e?.message || e);
    }

    return res.json({ success: true, message: "Requisito eliminado" });
  } catch (e) {
    console.error("requirements.remove error:", e);
    return res.status(500).json({ success: false, message: "Error eliminando requisito" });
  }
};

exports.restore = async (req, res) => {
  try {
    const current = await prisma.requirement.findUnique({
      where: { id: req.params.id },
      select: { id: true, code: true, projectId: true, deletedAt: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Requisito no encontrado" });
    }

    if (!current.deletedAt) {
      return res.status(400).json({ success: false, message: "El requisito no está eliminado" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "CONTRIBUTOR");
    if (!ok) return;

    const item = await prisma.requirement.update({ where: { id: req.params.id }, data: { deletedAt: null } });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.REQUIREMENT,
        entityId: current.id,
        action: ActivityAction.UPDATE,
        message: `Requisito restaurado: ${current.code}`,
      });
      broadcast("requirement_restored", { projectId: current.projectId, id: current.id, code: current.code });
    } catch (e) {
      console.warn("activity/sse restore:", e?.message || e);
    }

    return res.json({ success: true, data: item });
  } catch (e) {
    console.error("requirements.restore error:", e);
    return res.status(500).json({ success: false, message: "Error restaurando requisito" });
  }
};

exports.purge = async (req, res) => {
  try {
    const current = await prisma.requirement.findUnique({
      where: { id: req.params.id },
      select: { id: true, code: true, projectId: true },
    });

    if (!current) {
      return res.status(404).json({ success: false, message: "Requisito no encontrado" });
    }

    const ok = await ensureProjectRole(prisma, req, res, current.projectId, "MAINTAINER");
    if (!ok) return;

    await prisma.requirement.delete({ where: { id: req.params.id } });

    try {
      await logActivity(prisma, {
        req, projectId: current.projectId,
        entityType: ActivityEntity.REQUIREMENT,
        entityId: current.id,
        action: ActivityAction.DELETE,
        message: `Requisito PURGADO (hard delete): ${current.code}`,
      });
      broadcast("requirement_purged", { projectId: current.projectId, id: current.id, code: current.code });
    } catch (e) {
      console.warn("activity/sse purge:", e?.message || e);
    }

    return res.json({ success: true, message: "Requisito purgado permanentemente" });
  } catch (e) {
    console.error("requirements.purge error:", e);
    return res.status(500).json({ success: false, message: "Error purgando requisito" });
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
      if (REQ_COLUMNS[k]) return k;
      const found = Object.entries(REQ_COLUMNS).find(([, v]) => v.label.toLowerCase() === k.toLowerCase());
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

        if (key === "priority") payload.priority = normalizePriority(raw) || "MEDIUM";
        else if (key === "status") payload.status = normalizeStatus(raw) || "DRAFT";
        else payload[key] = raw || undefined;
      });

      if (!payload.code || !payload.title) {
        skipped++;
        continue;
      }

      const existing = await prisma.requirement.findFirst({
        where: { projectId, code: payload.code },
        select: { id: true },
      });

      if (!existing) {
        await prisma.requirement.create({ data: { ...payload, projectId } });
        created++;
      } else if (mode === "upsert") {
        await prisma.requirement.update({ where: { id: existing.id }, data: payload });
        updated++;
      } else {
        skipped++;
      }
    }

    try {
      await logActivity(prisma, {
        req, projectId,
        entityType: ActivityEntity.REQUIREMENT,
        action: ActivityAction.IMPORT,
        message: `Import CSV: ${created} creados, ${updated} actualizados`,
        meta: { processed, created, updated, skipped, mode },
      });
      broadcast("requirements_imported", { projectId, processed, created, updated, skipped, mode });
    } catch (e) {
      console.warn("activity/sse import:", e?.message || e);
    }

    return res.json({ success: true, processed, created, updated, skipped });
  } catch (e) {
    console.error("requirements.importCsv error:", e);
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
      if (it.code != null) patch.code = it.code;
      if (it.title != null) patch.title = it.title;
      if (it.description != null) patch.description = it.description;
      if (it.priority) patch.priority = normalizePriority(it.priority) || it.priority;
      if (it.status) patch.status = normalizeStatus(it.status) || it.status;
      if (it.acceptanceCriteria != null) patch.acceptanceCriteria = it.acceptanceCriteria;

      const r = await prisma.requirement.findFirst({
        where: { id: it.id, projectId },
        select: { id: true, code: true },
      });
      if (!r) continue;

      await prisma.requirement.update({ where: { id: r.id }, data: patch });
      updated++;

      try {
        await logActivity(prisma, {
          req, projectId,
          entityType: ActivityEntity.REQUIREMENT,
          entityId: r.id,
          action: ActivityAction.UPDATE,
          message: `Bulk update: ${r.code || r.id}`,
          meta: patch,
        });
      } catch {}
    }

    if (updated > 0) {
      broadcast("requirements_bulk_updated", { projectId, updated });
    }

    return res.json({ success: true, updated });
  } catch (e) {
    console.error("requirements.bulkUpdate error:", e);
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
      const r = await prisma.requirement.findFirst({
        where: { id, projectId },
        select: { id: true, code: true },
      });
      if (!r) continue;

      if (hard) {
        await prisma.requirement.delete({ where: { id: r.id } });
      } else {
        await prisma.requirement.update({ where: { id: r.id }, data: { deletedAt: new Date() } });
      }

      deleted++;

      try {
        await logActivity(prisma, {
          req, projectId,
          entityType: ActivityEntity.REQUIREMENT,
          entityId: r.id,
          action: ActivityAction.DELETE,
          message: `${hard ? "PURGE" : "Soft-delete"} (bulk): ${r.code || r.id}`,
        });
      } catch {}
    }

    if (deleted > 0) {
      broadcast("requirements_bulk_deleted", { projectId, deleted, mode: hard ? "hard" : "soft" });
    }

    return res.json({ success: true, deleted, mode: hard ? "hard" : "soft" });
  } catch (e) {
    console.error("requirements.bulkDelete error:", e);
    return res.status(500).json({ success: false, message: "Error en bulk delete" });
  }
};
