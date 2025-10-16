const express = require("express");
const router = express.Router();
const { authenticateToken, requireAdmin } = require("../middleware/auth");
const membersRouter = require("./projectMembers");
const ctrl = require("../controllers/projectsController");

// Middleware de autenticación para todas las rutas
router.use(authenticateToken);

/**
 * @route GET /api/projects
 * @desc Lista los proyectos del usuario autenticado
 * @access Private
 * @query { page?, pageSize?, search?, q?, sort?, order? }
 * @returns Proyectos paginados con contadores
 */
router.get("/", ctrl.listMine);

/**
 * @route GET /api/projects/all
 * @desc Lista todos los proyectos (solo administrador)
 * @access Private (ADMIN)
 * @query { page?, pageSize?, search?, q?, sort?, order? }
 * @returns Todos los proyectos con info del creador
 */
router.get("/all", requireAdmin, ctrl.list);

/**
 * @route POST /api/projects/import
 * @desc Importa un proyecto desde GitHub
 * @access Private
 * @body { url, token?, importIssues? }
 * @returns Proyecto creado con requirements importados
 */
router.post("/import", ctrl.importFromGithub);

/**
 * @route GET /api/projects/:id
 * @desc Obtiene un proyecto específico por ID
 * @access Private (PROJECT_OWNER, ADMIN)
 * @param { id } - ID del proyecto
 * @returns Proyecto con metadata y contadores
 */
router.get("/:id", ctrl.getById);

/**
 * @route POST /api/projects
 * @desc Crea un nuevo proyecto
 * @access Private
 * @body { name, description? }
 * @returns Proyecto creado
 */
router.post("/", ctrl.create);

/**
 * @route PATCH /api/projects/:id
 * @desc Actualiza un proyecto
 * @access Private (PROJECT_OWNER, ADMIN)
 * @param { id } - ID del proyecto
 * @body { name?, description?, status? }
 * @returns Proyecto actualizado
 */
router.patch("/:id", ctrl.update);

/**
 * @route DELETE /api/projects/:id
 * @desc Elimina un proyecto
 * @access Private (PROJECT_OWNER, ADMIN)
 * @param { id } - ID del proyecto
 * @returns { success: boolean }
 */
router.delete("/:id", ctrl.remove);

/**
 * Nested router para miembros del proyecto
 * @route /api/projects/:projectId/members
 */
router.use("/:projectId/members", membersRouter);

module.exports = router;
