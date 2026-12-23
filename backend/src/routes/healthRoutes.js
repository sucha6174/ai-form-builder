'use strict';

const express = require('express');

function createHealthRoutes({ conversationStore, llmService }) {
  const router = express.Router();

  // Contract endpoint: GET /health -> 200 { "status": "healthy" }
  router.get('/health', (req, res) => {
    res.status(200).json({ status: 'healthy' });
  });

  // Detailed readiness endpoint for operational monitoring
  router.get('/health/ready', async (req, res) => {
    const storeReady = await conversationStore.isReady();
    const llmConfigured = llmService.isConfigured();
    const statusCode = storeReady ? 200 : 503;

    res.status(statusCode).json({
      status: storeReady ? 'ready' : 'degraded',
      store: {
        type: conversationStore.type,
        connected: storeReady,
      },
      llm: {
        provider: llmService.provider,
        model: llmService.model,
        configured: llmConfigured,
      },
    });
  });

  return router;
}

module.exports = { createHealthRoutes };
