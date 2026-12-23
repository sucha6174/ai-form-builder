'use strict';

const { loadConfig } = require('./config');
const { createApp } = require('./app');

async function startServer() {
  const config = loadConfig();
  const { app, logger, conversationStore, llmService } = createApp({ config });

  try {
    await conversationStore.connect();
  } catch (error) {
    logger.error('Failed to connect to conversation store on startup', {
      storeType: conversationStore.type,
      error,
    });
    process.exit(1);
  }

  if (!llmService.isConfigured()) {
    logger.warn(
      'LLM_API_KEY is not configured or still uses a placeholder value. Set a valid key in backend/.env for live generation.'
    );
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info('AI Form Builder backend server started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      storeType: conversationStore.type,
      llmProvider: llmService.provider,
      llmModel: llmService.model,
      llmConfigured: llmService.isConfigured(),
    });
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful shutdown initiated', { signal });

    server.close(async () => {
      try {
        await conversationStore.close();
      } catch (err) {
        logger.error('Error closing conversation store during shutdown', { error: err });
      }
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  process.stderr.write(`Fatal startup error: ${err.message}\n`);
  process.exit(1);
});
