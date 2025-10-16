const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/reportsController");

// Middleware de autenticación para todas las rutas
router.use(authenticateToken);

/**
 * @route GET /api/reports/coverage/metrics
 * @desc Obtiene métricas de cobertura en tiempo real sin generar reporte
 * @access Private (VIEWER)
 * @query { projectId }
 * @returns Métricas calculadas dinámicamente
 */
router.get("/coverage/metrics", ctrl.coverageMetrics);

/**
 * @route GET /api/reports/export/matrix.csv
 * @desc Exporta matriz de trazabilidad en formato CSV
 * @access Private (VIEWER)
 * @query { projectId }
 * @returns Archivo CSV con matriz de requisitos vs pruebas
 */
router.get("/export/matrix.csv", ctrl.exportMatrixCsv);

/**
 * @route GET /api/reports/export/matrix.pdf
 * @desc Exporta matriz de trazabilidad en formato PDF
 * @access Private (VIEWER)
 * @query { projectId, inline? }
 * @returns Archivo PDF con matriz de trazabilidad
 */
router.get("/export/matrix.pdf", ctrl.exportMatrixPdf);

/**
 * @route POST /api/reports/generate
 * @desc Genera un reporte de cobertura
 * @access Private (VIEWER)
 * @body { projectId, format? } - format: "json" | "pdf"
 * @returns Reporte creado en BD (con PDF si format=pdf)
 */
router.post("/generate", ctrl.generateCoverage);

/**
 * @route GET /api/reports
 * @desc Lista reportes de un proyecto
 * @access Private (VIEWER)
 * @query { projectId }
 * @returns Lista de reportes generados
 */
router.get("/", ctrl.listByProject);

/**
 * @route GET /api/reports/:id
 * @desc Obtiene un reporte por ID
 * @access Private (VIEWER)
 * @param { id } - ID del reporte
 * @returns Reporte con metadata y datos
 */
router.get("/:id", ctrl.getById);

/**
 * @route GET /api/reports/:id/download.json
 * @desc Descarga reporte en formato JSON
 * @access Private (VIEWER)
 * @param { id } - ID del reporte
 * @returns Archivo JSON con datos del reporte
 */
router.get("/:id/download.json", ctrl.downloadJson);

/**
 * @route GET /api/reports/:id/download.pdf
 * @desc Descarga reporte en formato PDF
 * @access Private (VIEWER)
 * @param { id } - ID del reporte
 * @returns Archivo PDF para descarga (attachment)
 */
router.get("/:id/download.pdf", ctrl.downloadPdf);

/**
 * @route GET /api/reports/:id/view.pdf
 * @desc Visualiza reporte PDF en el navegador
 * @access Private (VIEWER)
 * @param { id } - ID del reporte
 * @returns Archivo PDF para visualización (inline)
 */
router.get("/:id/view.pdf", ctrl.viewPdf);

module.exports = router;
