const express = require("express");
const router = express.Router();

const AuthenticationController = require("../controllers/authentication");
const tokenChecker = require("../middleware/tokenChecker");

router.post("/", AuthenticationController.createToken);
router.delete("/", tokenChecker, AuthenticationController.deleteToken);

module.exports = router;
