export const notFoundHandler = (req, res) => {
  res.status(404).json({
    error: "Not Found",
    message: `Route ${req.method} ${req.originalUrl} was not found.`,
  });
};

export const errorHandler = (err, _req, res, _next) => {
  const statusCode = err.statusCode ?? 500;
  if (err.code === 11000) {
    return res.status(409).json({
      error: "DuplicateKeyError",
      message: "A record with this value already exists.",
      details: err.keyValue,
    });
  }

  if (err.name === "CastError") {
    return res.status(400).json({
      error: "InvalidIdentifier",
      message: "The requested resource id is not valid.",
    });
  }

  res.status(statusCode).json({
    error: err.name ?? "InternalServerError",
    message: err.message ?? "Unexpected backend error.",
    details: err.details,
  });
};
