// Route index — mounts the domain routers. Controllers stay thin; DB in services, logic in engine.
const express = require('express');

const router = express.Router();

router.use(require('./admin'));
router.use(require('./catalog'));
router.use(require('./claims'));
router.use(require('./agent'));

module.exports = router;
