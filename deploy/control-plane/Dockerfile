FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY index.html vite.config.ts tsconfig*.json ./
COPY src ./src
COPY shared ./shared
COPY public ./public
RUN npm run build
# No Chromium, FFmpeg, renderer WASM or project storage in the control-plane runtime.
FROM node:22-bookworm-slim
WORKDIR /app
RUN npm install --omit=dev --ignore-scripts --package-lock=false qrcode@1.5.4 && mkdir -p /app/data && chown node:node /app/data
COPY --from=build /app/dist ./dist
RUN rm -rf /app/dist/cavalry
COPY server/byoc ./server/byoc
COPY server/totp-auth.mjs server/passwords.mjs ./server/
COPY scripts/start.mjs scripts/setup-owner.mjs ./scripts/
ENV NODE_ENV=production CAVALRY_MODE=control-plane HOST=0.0.0.0 API_PORT=3001 DATA_DIR=/app/data
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","scripts/start.mjs"]
