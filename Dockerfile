FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx playwright install --with-deps chromium
COPY index.html vite.config.ts tsconfig*.json ./
COPY src ./src
COPY public ./public
COPY server ./server
COPY shared ./shared
COPY scripts ./scripts
COPY deploy ./deploy
RUN npm run build && npm prune --omit=dev && mkdir -p /app/data && chown -R node:node /app/data /root/.cache/ms-playwright && mv /root/.cache/ms-playwright /opt/playwright
ENV NODE_ENV=production HOST=0.0.0.0 API_PORT=3001 DATA_DIR=/app/data PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "--experimental-strip-types", "scripts/start.mjs"]
