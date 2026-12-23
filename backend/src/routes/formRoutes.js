'use strict';

const express = require('express');
const { BadRequestError, NotFoundError } = require('../middleware/errorHandler');

const CONVERSATION_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function createFormRoutes({ formGenerationService, config }) {
  const router = express.Router();

  router.post('/generate', async (req, res, next) => {
    try {
      const { prompt, conversationId } = req.body || {};

      if (typeof prompt !== 'string' || prompt.trim().length === 0) {
        throw new BadRequestError('Request body must include a non-empty string "prompt".');
      }

      if (prompt.length > config.maxPromptLength) {
        throw new BadRequestError(`"prompt" must not exceed ${config.maxPromptLength} characters.`);
      }

      if (conversationId !== undefined && conversationId !== null && conversationId !== '') {
        if (typeof conversationId !== 'string' || !CONVERSATION_ID_PATTERN.test(conversationId)) {
          throw new BadRequestError(
            '"conversationId" must be an alphanumeric string (1-128 chars, hyphens/underscores allowed).'
          );
        }
      }

      let mockFailureCount = 0;
      if (req.query.mock_llm_failure !== undefined) {
        const parsed = Number.parseInt(String(req.query.mock_llm_failure), 10);
        if (!Number.isFinite(parsed) || parsed < 0) {
          throw new BadRequestError('"mock_llm_failure" query parameter must be a non-negative integer.');
        }
        mockFailureCount = parsed;
      }

      const result = await formGenerationService.generateForm({
        prompt: prompt.trim(),
        conversationId: conversationId ? conversationId.trim() : undefined,
        mockFailureCount,
      });

      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get('/conversations/:conversationId', async (req, res, next) => {
    try {
      const { conversationId } = req.params;
      if (!CONVERSATION_ID_PATTERN.test(conversationId)) {
        throw new BadRequestError('Invalid conversationId format.');
      }

      const conversation = await formGenerationService.getConversation(conversationId);
      if (!conversation) {
        throw new NotFoundError(`Conversation "${conversationId}" not found.`);
      }

      return res.status(200).json(conversation);
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/conversations/:conversationId', async (req, res, next) => {
    try {
      const { conversationId } = req.params;
      if (!CONVERSATION_ID_PATTERN.test(conversationId)) {
        throw new BadRequestError('Invalid conversationId format.');
      }

      const deleted = await formGenerationService.deleteConversation(conversationId);
      if (!deleted) {
        throw new NotFoundError(`Conversation "${conversationId}" not found.`);
      }

      return res.status(200).json({ deleted: true, conversationId });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = { createFormRoutes };
