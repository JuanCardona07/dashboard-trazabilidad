const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/requirementsController");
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
 * @route POST /api/requirements/bulk/import
 * @desc Importa requisitos desde CSV
 * @access Private (CONTRIBUTOR)
 * @body { projectId, mode? } (multipart)
 * @file file - Archivo CSV
 */
router.post("/bulk/import", upload.single("file"), ctrl.importCsv);

/**
 * @route POST /api/requirements/bulk/update
 * @desc Actualiza múltiples requisitos
 * @access Private (CONTRIBUTOR)
 * @body { projectId, items[] }
 */
router.post("/bulk/update", ctrl.bulkUpdate);

/**
 * @route POST /api/requirements/bulk/delete
 * @desc Elimina múltiples requisitos
 * @access Private (CONTRIBUTOR soft, MAINTAINER hard)
 * @body { projectId, ids[], hard? }
 */
router.post("/bulk/delete", ctrl.bulkDelete);

/**
 * @route GET /api/requirements
 * @desc Lista requisitos con filtros y exportación CSV
 * @access Private (VIEWER)
 * @query { projectId, page?, pageSize?, search?, priorities?, statuses?, format?, columns?, includeDeleted? }
 */
router.get("/", ctrl.list);

/**
 * @route GET /api/requirements/:id
 * @desc Obtiene un requisito por ID
 * @access Private (VIEWER)
 * @param { id } - ID del requisito
 */
router.get("/:id", ctrl.getById);

/**
 * @route POST /api/requirements
 * @desc Crea un nuevo requisito
 * @access Private (CONTRIBUTOR)
 * @body { projectId, code, title, description?, priority?, status?, acceptanceCriteria? }
 */
router.post("/", ctrl.create);

/**
 * @route PATCH /api/requirements/:id
 * @desc Actualiza un requisito
 * @access Private (CONTRIBUTOR)
 * @param { id } - ID del requisito
 * @body { code?, title?, description?, priority?, status?, acceptanceCriteria? }
 */
router.patch("/:id", ctrl.update);

/**
 * @route DELETE /api/requirements/:id
 * @desc Elimina un requisito (soft delete)
 * @access Private (CONTRIBUTOR)
 * @param { id } - ID del requisito
 */
router.delete("/:id", ctrl.remove);

/**
 * @route POST /api/requirements/:id/restore
 * @desc Restaura un requisito eliminado
 * @access Private (CONTRIBUTOR)
 * @param { id } - ID del requisito
 */
router.post("/:id/restore", ctrl.restore);

/**
 * @route DELETE /api/requirements/:id/purge
 * @desc Elimina permanentemente un requisito (hard delete)
 * @
 */

module.exports = router;
