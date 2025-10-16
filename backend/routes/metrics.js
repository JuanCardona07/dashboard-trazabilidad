const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/metricsController");

// Middleware de autenticación para todas las rutas
router.use(authenticateToken);

/**
 * @route GET /api/metrics/coverage
 * @desc Obtiene métricas de cobertura: requisitos, pruebas, enlaces y porcentajes
 * @access Private (VIEWER)
 * @query { projectId }
 * @returns Totales, desglose por prioridad, estados de requisitos/pruebas, resumen
 */
router.get("/coverage", ctrl.coverage);

/**
 * @route GET /api/metrics/traceability-matrix
 * @desc Obtiene matriz de trazabilidad (requisitos vs pruebas vinculadas)
 * @access Private (VIEWER)
 * @query { projectId }
 * @returns Matriz con requisitos y sus pruebas asociadas
 */
router.get("/traceability-matrix", ctrl.traceabilityMatrix);

/**
 * @route GET /api/metrics/gaps
 * @desc Identifica brechas: requisitos sin pruebas vinculadas
 * @access Private (VIEWER)
 * @query { projectId }
 * @returns Lista de requisitos sin cobertura, agrupados por prioridad
 */
router.get("/gaps", ctrl.gaps);

module.exports = router;
