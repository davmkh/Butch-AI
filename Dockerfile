# Butch AI: one image that serves the web app and the API (same layout as the Railway deploy).
#
#   docker build -t butch-ai .
#   docker run --rm -p 3001:3001 -e DATABASE_URL=postgresql://... butch-ai
#
# Then open http://localhost:3001. DATABASE_URL is required because the image runs in production
# mode. Add DEEPSEEK_API_KEY for AI replies; without it Butch answers from the knowledge base.

FROM node:24-slim AS build
WORKDIR /app

# Prisma looks for OpenSSL when it generates the client.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# Install dependencies first so Docker can reuse this layer when only source files change.
# The e2e workspace (Playwright and its browsers) is not needed to build or run the app.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
COPY e2e/package.json e2e/
RUN npm ci --workspace=shared --workspace=server --workspace=client --include-workspace-root

COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY client client

# Build the React app into client/dist and generate the Prisma client (no database needed).
RUN npm run build && npm run db:generate -w server


FROM node:24-slim
WORKDIR /app

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# Production mode: the API also serves client/dist, and DATABASE_URL must be set.
ENV NODE_ENV=production
ENV PORT=3001

# node_modules is kept whole (not pruned) so `npm run db:deploy -w server` can still apply
# migrations from inside the container.
COPY --from=build --chown=node:node /app /app

USER node
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Node 24 runs the TypeScript files directly, so there is no server build step.
CMD ["node", "server/src/index.ts"]
