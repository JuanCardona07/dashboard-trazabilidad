const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const { list } = require("../controllers/activityController");

router.use(authenticateToken);
router.get("/", list);

module.exports = router;
