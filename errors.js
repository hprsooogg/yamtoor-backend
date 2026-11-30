function notFound(req, res) {
  res.status(404).json({ error: "NOT_FOUND" });
}
function errorHandler(err, req, res, next) {
  console.error(err);
  if (err && err.name === "ZodError") {
    return res.status(400).json({ error: "VALIDATION_ERROR", details: err.issues });
  }
  res.status(500).json({ error: "INTERNAL_SERVER_ERROR" });
}
module.exports = { notFound, errorHandler };
