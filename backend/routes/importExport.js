const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/importExportController");

// Middleware de autenticación para todas las rutas
router.use(authenticateToken);

/**
 * @route GET /api/import-export/requirements/export
 * @desc Exporta requisitos a CSV
 * @access Private (VIEWER)
 * @query { projectId, columns? }
 */
router.get("/requirements/export", ctrl.exportRequirements);

/**
 * @route GET /api/import-export/tests/export
 * @desc Exporta pruebas a CSV
 * @access Private (VIEWER)
 * @query { projectId, columns? }
 */
router.get("/tests/export", ctrl.exportTests);

/**
 * @route POST /api/import-export/requirements/import
 * @desc Importa requisitos desde CSV
 * @access Private (CONTRIBUTOR)
 * @body { projectId, mode? }
 * @file file (multipart/form-data)
 * @modes "create" | "skip-duplicates" (default) | "upsert"
 */
router.post(
  "/requirements/import",
  ctrl.uploadMiddleware,
  ctrl.importRequirements
);

/**
 * @route POST /api/import-export/tests/import
 * @desc Importa pruebas desde CSV
 * @access Private (CONTRIBUTOR)
 * @body { projectId, mode? }
 * @file file (multipart/form-data)
 * @modes "create" | "skip-duplicates" (default) | "upsert"
 */
router.post("/tests/import", ctrl.uploadMiddleware, ctrl.importTests);

/**
 * @route GET /api/import-export/templates/requirements.csv
 * @desc Descargar plantilla CSV para requisitos
 * @access Private
 */
router.get("/templates/requirements.csv", ctrl.templateRequirements);

/**
 * @route GET /api/import-export/templates/tests.csv
 * @desc Descargar plantilla CSV para pruebas
 * @access Private
 */
router.get("/templates/tests.csv", ctrl.templateTests);

module.exports = router;
