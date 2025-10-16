const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const ctrl = require("../controllers/traceabilityController");
const multer = require("multer");

const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } });

router.use(authenticateToken);

// Listado por proyecto
router.get("/", ctrl.listByProject);

// Enlaces por entidad
router.get("/for-requirement/:requirementId", ctrl.listForRequirement);
router.get("/for-test/:testId", ctrl.listForTest);

// Matriz
router.get("/matrix", ctrl.matrixByProject);

// Crear enlace Requirement - Test
router.post("/link", ctrl.link);

router.delete("/link", ctrl.unlinkByPair);

// Importar CSV (multipart/form-data con campo "file" y "projectId")
router.post("/import", upload.single("file"), ctrl.importCsv);

// Eliminar enlace (por id)
router.delete("/:id", ctrl.unlinkById);

// Eliminar enlace (por par requirementId - testId) - ruta raíz opcional
router.delete("/", ctrl.unlinkByPair);

module.exports = router;
