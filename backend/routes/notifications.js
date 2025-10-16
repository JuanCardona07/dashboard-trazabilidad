const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/notificationsController");

// Middleware de autenticación para todas las rutas
router.use(authenticateToken);

/**
 * @route GET /api/notifications
 * @desc Lista notificaciones del usuario autenticado
 * @access Private
 * @query { projectId?, unread?, page?, pageSize? }
 * @returns Notificaciones paginadas con info del proyecto
 */
router.get("/", ctrl.list);

/**
 * @route GET /api/notifications/unread-count
 * @desc Obtiene el contador de notificaciones no leídas
 * @access Private
 * @query { projectId? }
 * @returns { unreadCount: number }
 */
router.get("/unread-count", ctrl.unreadCount);

/**
 * @route POST /api/notifications/mark-all-read
 * @desc Marca todas las notificaciones como leídas
 * @access Private
 * @body { projectId? }
 * @returns { updated: number } - Cantidad de notificaciones actualizadas
 */
router.post("/mark-all-read", ctrl.markAllRead);

/**
 * @route POST /api/notifications/:id/read
 * @desc Marca una notificación específica como leída
 * @access Private
 * @param { id } - ID de la notificación
 * @returns { success: boolean }
 */
router.post("/:id/read", ctrl.markRead);

/**
 * @route DELETE /api/notifications/:id
 * @desc Elimina una notificación
 * @access Private
 * @param { id } - ID de la notificación
 * @returns { success: boolean }
 */
router.delete("/:id", ctrl.delete);

module.exports = router;
