// Demo for the FrankenStack PR review: this file contains bugs on purpose.
// It is not imported by the app. This branch is never merged.
const express = require("express");
const { exec } = require("child_process");
const router = express.Router();

router.post("/exports", (req, res) => {
  exec("tar czf /tmp/export.tgz " + req.body.folder, () => res.send("ok"));
});

router.get("/go", (req, res) => {
  const next = req.query.next;
  res.redirect(next);
});

module.exports = router;
