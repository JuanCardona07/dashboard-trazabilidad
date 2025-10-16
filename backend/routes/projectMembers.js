const express = require("express");
const router = express.Router({ mergeParams: true });
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/projectMembersController");

// Middleware de autenticación para todas las rutas
router.use(authenticateToken);

/**
 * @route GET /api/projects/:projectId/members
 * @desc Lista todos los miembros del proyecto
 * @access Private (PROJECT_MEMBER)
 * @param { projectId } - ID del proyecto
 * @returns Array de miembros con info del usuario
 */
router.get("/", ctrl.list);

/**
 * @route POST /api/projects/:projectId/members
 * @desc Agrega un nuevo miembro al proyecto
 * @access Private (OWNER, MAINTAINER)
 * @param { projectId } - ID del proyecto
 * @body { email, role }
 * @returns El miembro agregado
 */
router.post("/", ctrl.add);

/**
 * @route PATCH /api/projects/:projectId/members/:userId
 * @desc Actualiza el rol de un miembro del proyecto
 * @access Private (OWNER, MAINTAINER)
 * @param { projectId } - ID del proyecto
 * @param { userId } - ID del usuario
 * @body { role }
 * @returns El miembro actualizado
 */
router.patch("/:userId", ctrl.update);

/**
 * @route DELETE /api/projects/:projectId/members/:userId
 * @desc Elimina un miembro del proyecto
 * @access Private (OWNER, MAINTAINER)
 * @param { projectId } - ID del proyecto
 * @param { userId } - ID del usuario a eliminar
 * @returns { success: boolean }
 */
router.delete("/:userId", ctrl.remove);

/**
 * @route POST /api/projects/:projectId/clone
 * @desc Clona un proyecto con todos sus requisitos, pruebas y enlaces de trazabilidad
 * @access Private (OWNER, MAINTAINER, ADMIN)
 * @param { projectId } - ID del proyecto a clonar
 * @returns El nuevo proyecto clonado
 */
router.post("/:projectId/clone", ctrl.clone);

module.exports = router;
