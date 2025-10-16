const Joi = require("joi");
const { parsePage, parsePageSize, parseOrder } = require("../utils/pagination");
const prisma = require("../prismaClient");

const createQ = Joi.object({
  name: Joi.string().trim().min(2).max(255).required(),
  description: Joi.string().allow("", null).max(1000),
});

const updateQ = Joi.object({
  name: Joi.string().trim().min(2).max(255),
  description: Joi.string().allow("", null).max(1000),
  status: Joi.string().valid("ACTIVE", "INACTIVE", "COMPLETED"),
});

const importGithubQ = Joi.object({
  url: Joi.string().uri().required(),
  token: Joi.string().allow("", null),
  importIssues: Joi.boolean().default(true),
});

const DEFAULT_ORDER = [{ createdAt: "desc" }];

function getSearchParam(query) {
  return (query.q || query.search || "").trim();
}

function parseGithubUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("URL inválida");
  }

  if (!/^(www\.)?github\.com$/i.test(u.hostname)) {
    throw new Error("La URL debe ser de github.com");
  }

  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error(
      "La URL debe ser del tipo https://github.com/<owner>/<repo>"
    );
  }

  const [owner, repo] = parts;
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

function pickRequirementLabel(labels) {
  const names = (labels || []).map((l) =>
    typeof l === "string" ? l.toLowerCase() : (l.name || "").toLowerCase()
  );
  const wanted = [
    "requirement",
    "requisito",
    "req",
    "user story",
    "story",
    "feature",
  ];
  return names.some((n) => wanted.includes(n));
}

function ghHeaders(token) {
  const headers = {
    "User-Agent": "dashboard-trazabilidad",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const t = (token && token.trim()) || process.env.GITHUB_TOKEN || "";
  if (t) headers.Authorization = `Bearer ${t}`;
  return headers;
}

async function fetchGithubRepoMeta(owner, repo, token) {
  try {
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: ghHeaders(token),
    });
    if (!r.ok) return { ok: false, status: r.status };

    const j = await r.json();
    return {
      ok: true,
      data: {
        description: j.description || null,
        homepage: j.homepage || null,
        topics: Array.isArray(j.topics) ? j.topics : [],
        license: j.license?.spdx_id || null,
        stars: j.stargazers_count ?? null,
        forks: j.forks_count ?? null,
        name: j.name,
        full_name: j.full_name,
      },
    };
  } catch (e) {
    console.error("fetchGithubRepoMeta error:", e);
    return { ok: false, status: 500 };
  }
}

async function fetchGithubAllIssues(owner, repo, token) {
  const out = [];
  let page = 1;

  while (true) {
    const url = `https://api.github.com/repos/${owner}/${repo}/issues?state=all&per_page=100&page=${page}`;

    try {
      const r = await fetch(url, { headers: ghHeaders(token) });

      if (r.status === 404) {
        throw Object.assign(new Error("Repo no encontrado"), { status: 404 });
      }
      if (r.status === 401) {
        throw Object.assign(new Error("Token inválido o no autorizado"), {
          status: 401,
        });
      }
      if (r.status === 403) {
        throw Object.assign(
          new Error("Acceso prohibido o rate limit alcanzado"),
          { status: 403 }
        );
      }
      if (!r.ok) {
        throw Object.assign(new Error("Error en GitHub API"), {
          status: r.status,
        });
      }

      const batch = await r.json();
      if (!Array.isArray(batch) || batch.length === 0) break;

      out.push(...batch);
      if (batch.length < 100) break;

      page += 1;
    } catch (e) {
      console.error("fetchGithubAllIssues error:", e);
      throw e;
    }
  }

  return out;
}

exports.listMine = async (req, res) => {
  try {
    const page = parsePage(req.query.page);
    const pageSize = parsePageSize(req.query.pageSize);
    const search = getSearchParam(req.query);
    const orderBy =
      parseOrder(req.query.sort, req.query.order, [
        "createdAt",
        "name",
        "updatedAt",
      ]) || DEFAULT_ORDER;

    const where = {
      createdById: req.user.userId,
      ...(search && {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      }),
    };

    const [total, rows] = await Promise.all([
      prisma.project.count({ where }),
      prisma.project.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          description: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          createdById: true,
          _count: { select: { members: true, requirements: true, tests: true } },
        },
      }),
    ]);

    return res.json({
      success: true,
      data: rows,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (e) {
    console.error("projects.listMine error:", e);
    return res.status(500).json({
      success: false,
      message: "Error listando mis proyectos",
    });
  }
};

exports.list = async (req, res) => {
  try {
    const page = parsePage(req.query.page);
    const pageSize = parsePageSize(req.query.pageSize);
    const search = getSearchParam(req.query);
    const orderBy =
      parseOrder(req.query.sort, req.query.order, [
        "createdAt",
        "name",
        "updatedAt",
      ]) || DEFAULT_ORDER;

    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
          ],
        }
      : {};

    const [total, rows] = await Promise.all([
      prisma.project.count({ where }),
      prisma.project.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          description: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          createdById: true,
          createdBy: { select: { email: true } },
          _count: { select: { members: true, requirements: true, tests: true } },
        },
      }),
    ]);

    return res.json({
      success: true,
      data: rows,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (e) {
    console.error("projects.list error:", e);
    return res.status(500).json({
      success: false,
      message: "Error listando proyectos",
    });
  }
};

exports.getById = async (req, res) => {
  try {
    const project = await prisma.project.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        createdById: true,
        createdBy: { select: { email: true, firstName: true, lastName: true } },
        _count: { select: { members: true, requirements: true, tests: true } },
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
      project.createdById !== req.user.userId &&
      req.user.role !== "ADMIN"
    ) {
      return res.status(403).json({
        success: false,
        message: "Acceso denegado",
      });
    }

    return res.json({ success: true, data: project });
  } catch (e) {
    console.error("projects.getById error:", e);
    return res.status(500).json({
      success: false,
      message: "Error obteniendo proyecto",
    });
  }
};

exports.create = async (req, res) => {
  try {
    const { error, value } = createQ.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const project = await prisma.project.create({
      data: {
        name: value.name.trim(),
        description: value.description?.trim() || null,
        createdById: req.user.userId,
      },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        createdById: true,
      },
    });

    return res.status(201).json({ success: true, data: project });
  } catch (e) {
    console.error("projects.create error:", e);
    return res.status(500).json({
      success: false,
      message: "Error creando proyecto",
    });
  }
};

exports.update = async (req, res) => {
  try {
    const { error, value } = updateQ.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.details[0].message,
      });
    }

    const project = await prisma.project.findUnique({
      where: { id: req.params.id },
      select: { createdById: true },
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Proyecto no encontrado",
      });
    }

    if (
      project.createdById !== req.user.userId &&
      req.user.role !== "ADMIN"
    ) {
      return res.status(403).json({
        success: false,
        message: "Acceso denegado",
      });
    }

    const data = {};
    if (value.name !== undefined) data.name = value.name.trim();
    if (value.description !== undefined)
      data.description = value.description?.trim() || null;
    if (value.status !== undefined) data.status = value.status;

    const updated = await prisma.project.update({
      where: { id: req.params.id },
      data,
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        createdById: true,
      },
    });

    return res.json({ success: true, data: updated });
  } catch (e) {
    console.error("projects.update error:", e);
    return res.status(500).json({
      success: false,
      message: "Error actualizando proyecto",
    });
  }
};

exports.remove = async (req, res) => {
  try {
    const project = await prisma.project.findUnique({
      where: { id: req.params.id },
      select: { createdById: true },
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Proyecto no encontrado",
      });
    }

    if (
      project.createdById !== req.user.userId &&
      req.user.role !== "ADMIN"
    ) {
      return res.status(403).json({
        success: false,
        message: "Acceso denegado",
      });
    }

    await prisma.project.delete({ where: { id: req.params.id } });

    return res.json({ success: true, message: "Proyecto eliminado" });
  } catch (e) {
    console.error("projects.remove error:", e);
    return res.status(500).json({
      success: false,
      message: "Error eliminando proyecto",
    });
  }
};

exports.importFromGithub = async (req, res) => {
  try {
    const { error, value } = importGithubQ.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "Datos inválidos",
      });
    }

    const { url, token, importIssues } = value;

    let parsed;
    try {
      parsed = parseGithubUrl(url);
    } catch (err) {
      return res.status(400).json({
        success: false,
        message: err.message,
      });
    }

    // Obtener metadata del repositorio
    const metaResp = await fetchGithubRepoMeta(
      parsed.owner,
      parsed.repo,
      token
    );

    if (!metaResp.ok) {
      const st = metaResp.status || 500;
      let msg = "No se pudo acceder al repositorio";
      if (st === 404) msg = "Repositorio no encontrado o privado sin permisos";
      if (st === 401) msg = "Token inválido o no provisto";
      if (st === 403) msg = "Acceso prohibido o rate limit alcanzado";

      return res.status(Math.min(st, 500)).json({
        success: false,
        message: msg,
      });
    }

    const repoMeta = metaResp.data;

    // Generar nombre único para el proyecto
    const baseName = `${parsed.owner}/${parsed.repo}`;
    let projectName = baseName;
    let attempt = 1;

    while (true) {
      const exists = await prisma.project.findFirst({
        where: { name: projectName, createdById: req.user.userId },
        select: { id: true },
      });
      if (!exists) break;
      attempt += 1;
      projectName = `${baseName} (${attempt})`;
    }

    // Crear proyecto
    const project = await prisma.project.create({
      data: {
        name: projectName,
        description:
          (repoMeta?.description &&
            repoMeta.description.substring(0, 500)) ||
          `Importado desde ${parsed.url}`,
        createdById: req.user.userId,
      },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        createdById: true,
      },
    });

    let imported = 0;

    // Importar issues si está habilitado
    if (importIssues) {
      try {
        const allIssues = await fetchGithubAllIssues(
          parsed.owner,
          parsed.repo,
          token
        );

        const onlyIssues = allIssues.filter((it) => !it.pull_request);
        const reqIssues = onlyIssues.filter((it) =>
          pickRequirementLabel(it.labels)
        );

        const rows = reqIssues.map((it) => ({
          code: `GH-${it.number}`,
          title: (it.title || `Issue ${it.number}`).slice(0, 255),
          description: it.body || null,
          priority: "MEDIUM",
          status: "DRAFT",
          projectId: project.id,
        }));

        if (rows.length) {
          const CHUNK = 100;
          for (let i = 0; i < rows.length; i += CHUNK) {
            const slice = rows.slice(i, i + CHUNK);
            const result = await prisma.requirement.createMany({
              data: slice,
              skipDuplicates: true,
            });
            imported += result.count;
          }
        }
      } catch (issueErr) {
        console.warn("Error importando issues:", issueErr);
        // No fallar la importación si hay error en issues
      }
    }

    return res.status(201).json({
      success: true,
      message: "Proyecto importado desde GitHub",
      data: {
        project,
        importedRequirements: imported,
        source: {
          provider: "github",
          owner: parsed.owner,
          repo: parsed.repo,
          url: parsed.url,
        },
      },
      meta: {
        github: repoMeta,
      },
    });
  } catch (e) {
    console.error("projects.importFromGithub error:", e);
    const status = e.status || e.statusCode || 500;
    let msg = "No se pudo importar el proyecto";
    if (status === 404) msg = "Repositorio no encontrado o sin permisos";
    if (status === 401) msg = "Token inválido o no provisto";
    if (status === 403) msg = "Acceso prohibido o rate limit alcanzado";

    return res.status(Math.min(status, 500)).json({
      success: false,
      message: msg,
    });
  }
};
