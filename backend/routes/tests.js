const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/testsController");
const multer = require("multer");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "text/csv" || file.mimetype === "application/vnd.ms-excel") {
      cb(null, true);
    } else {
      cb(new Error("Solo se permiten archivos CSV"));
    }
  },
});

// Middleware de autenticación para todas las rutas
router.use(authenticateToken);

/**
 * @route POST /api/tests/bulk/import
 * @desc Importa pruebas desde CSV
 * @access Private (CONTRIBUTOR)
 * @body { projectId, mode? } (multipart)
 * @file file - Archivo CSV
 */
router.post("/bulk/import", upload.single("file"), ctrl.importCsv);

/**
 * @route POST /api/tests/bulk/update
 * @desc Actualiza múltiples pruebas
 * @access Private (CONTRIBUTOR)
 * @body { projectId, items[] }
 */
router.post("/bulk/update", ctrl.bulkUpdate);

/**
 * @route POST /api/tests/bulk/delete
 * @desc Elimina múltiples pruebas
 * @access Private (CONTRIBUTOR soft, MAINTAINER hard)
 * @body { projectId, ids[], hard? }
 */
router.post("/bulk/delete", ctrl.bulkDelete);

/**
 * @route GET /api/tests
 * @desc Lista pruebas con filtros y exportación CSV
 * @access Private (VIEWER)
 * @query { projectId, page?, pageSize?, search?, types?, statuses?, format?, columns?, includeDeleted? }
 */
router.get("/", ctrl.list);

/**
 * @route GET /api/tests/:id
 * @desc Obtiene una prueba por ID
 * @access Private (VIEWER)
 * @param { id } - ID de la prueba
 */
router.get("/:id", ctrl.getById);

/**
 * @route POST /api/tests
 * @desc Crea una nueva prueba
 * @access Private (CONTRIBUTOR)
 * @body { projectId, name, description?, testType?, status?, filePath? }
 */
router.post("/", ctrl.create);

/**
 * @route PATCH /api/tests/:id
 * @desc Actualiza una prueba
 * @access Private (CONTRIBUTOR)
 * @param { id } - ID de la prueba
 * @body { name?, description?, testType?, status?, filePath? }
 */
router.patch("/:id", ctrl.update);

/**
 * @route DELETE /api/tests/:id
 * @desc Elimina una prueba (soft delete)
 * @access Private (CONTRIBUTOR)
 * @param { id } - ID de la prueba
 */
router.delete("/:id", ctrl.remove);

/**
 * @route POST /api/tests/:id/restore
 * @desc Restaura una prueba eliminada
 * @access Private (CONTRIBUTOR)
 * @param { id } - ID de la prueba
 */
router.post("/:id/restore", ctrl.restore);

/**
 * @route DELETE /api/tests/:id/purge
 * @desc Elimina permanentemente una prueba (hard delete)
 * @access Private (MAINTAINER)
 * @param { id } - ID de la prueba
 */
router.delete("/:id/purge", ctrl.purge);

module.exports = router;
