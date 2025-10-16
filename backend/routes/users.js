const express = require("express");
const router = express.Router();
const { authenticateToken, requireAdmin } = require("../middleware/auth");
const ctrl = require("../controllers/usersController");

router.use(authenticateToken);

// Solo ADMIN puede listar/crear/eliminar
router.get("/", requireAdmin, ctrl.list);
router.post("/", requireAdmin, ctrl.create);
router.delete("/:id", requireAdmin, ctrl.remove);

// Cualquier usuario puede ver/editar su propio perfil
router.get("/:id", ctrl.getById);
router.patch("/:id", ctrl.update);

module.exports = router;
