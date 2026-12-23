'use strict';

class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

class BadRequestError extends AppError {
  constructor(message, details) {
    super(message, 400, 'BAD_REQUEST', details);
  }
}

class NotFoundError extends AppError {
  constructor(message) {
    super(message, 404, 'NOT_FOUND');
  }
}

class LlmConfigurationError extends AppError {
  constructor(message) {
    super(message, 503, 'LLM_NOT_CONFIGURED');
  }
}

class LlmProviderError extends AppError {
  constructor(message, statusCode = 502) {
    super(message, statusCode, 'LLM_PROVIDER_ERROR');
  }
}

class SchemaValidationExhaustedError extends AppError {
  constructor(message = 'Failed to generate valid schema after multiple attempts.') {
    super(message, 500, 'SCHEMA_VALIDATION_FAILED');
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

function createErrorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return function errorHandler(err, req, res, next) {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }

    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }

    const statusCode = err instanceof AppError ? err.statusCode : 500;
    const isServerError = statusCode >= 500;

    if (isServerError) {
      logger.error('Request failed with server error', {
        method: req.method,
        path: req.originalUrl,
        statusCode,
        error: err,
      });
    } else {
      logger.warn('Request failed with client error', {
        method: req.method,
        path: req.originalUrl,
        statusCode,
        message: err.message,
      });
    }

    const message =
      err instanceof AppError
        ? err.message
        : 'An unexpected internal server error occurred.';

    const body = { error: message };
    if (err instanceof AppError && err.details) {
      body.details = err.details;
    }

    return res.status(statusCode).json(body);
  };
}

module.exports = {
  AppError,
  BadRequestError,
  NotFoundError,
  LlmConfigurationError,
  LlmProviderError,
  SchemaValidationExhaustedError,
  notFoundHandler,
  createErrorHandler,
};
