FROM node:22-alpine

# Install curl for container health checks
RUN apk add --no-cache curl

WORKDIR /app

# Install production dependencies first for better layer caching
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev 2>/dev/null || npm install --omit=dev

# Copy application source
COPY src ./src

# Run as non-root user
USER node

ENV NODE_ENV=production
ENV API_PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:${API_PORT}/health || exit 1

CMD ["node", "src/server.js"]
