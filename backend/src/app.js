'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createLogger } = require('./utils/logger');
const { createLlmService } = require('./services/llmService');
const { createConversationStore } = require('./services/conversationStore');
const { createFormGenerationService } = require('./services/formGenerationService');
const { createHealthRoutes } = require('./routes/healthRoutes');
const { createFormRoutes } = require('./routes/formRoutes');
const { notFoundHandler, createErrorHandler } = require('./middleware/errorHandler');

function createApp({
  config,
  logger = createLogger(config.logLevel),
  conversationStore = createConversationStore(config.store, logger),
  llmService = createLlmService(config.llm, logger),
} = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server requests (curl, health checks, tests)
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '100kb' }));

  // Request logging middleware
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path === '/health') return;
      logger.info('HTTP request completed', {
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  // Rate limit API routes to protect LLM quota
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment and try again.' },
  });

  const formGenerationService = createFormGenerationService({
    config,
    llmService,
    conversationStore,
    logger,
  });

  app.use(createHealthRoutes({ conversationStore, llmService }));
  app.use('/api/form', apiLimiter, createFormRoutes({ formGenerationService, config }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return { app, logger, conversationStore, llmService, formGenerationService };
}

module.exports = { createApp };
