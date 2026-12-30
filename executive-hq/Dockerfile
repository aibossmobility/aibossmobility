FROM node:24-bookworm-slim
WORKDIR /app
COPY executive-hq/package.json executive-hq/package-lock.json ./executive-hq/
RUN npm ci --prefix executive-hq --omit=dev --ignore-scripts --no-audit --no-fund \
    && node -e "require('./executive-hq/node_modules/google-auth-library')" \
    && mkdir -m 700 /app/data && chown node:node /app/data
COPY ai-boss-owner-sso.js ./
COPY executive-hq/staging-server.cjs executive-hq/staging-login.cjs executive-hq/owner-route.cjs executive-hq/render.cjs executive-hq/sheets-quota.cjs executive-hq/tracker-evidence.cjs executive-hq/tracker-bridge.cjs executive-hq/stripe-snapshot.cjs executive-hq/tracker-attention.cjs executive-hq/marketing-snapshot.cjs executive-hq/music-snapshot.cjs ./executive-hq/
USER node
ENV NODE_ENV=production
CMD ["node", "executive-hq/staging-server.cjs"]
