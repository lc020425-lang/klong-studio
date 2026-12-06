# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:24-alpine AS builder
WORKDIR /build
COPY skills/klong-image skills/klong-image
RUN cd skills/klong-image/web && npm ci && npm run build

FROM node:24-alpine
WORKDIR /app
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev && mkdir -p /data && chown node:node /data && chmod 700 /data
COPY server/*.js ./server/
COPY --from=builder /build/skills/klong-image/assets/prompt-studio ./skills/klong-image/assets/prompt-studio
ENV PORT=8765 STUDIO_HOST=0.0.0.0 STUDIO_DATA_DIR=/data
USER node
EXPOSE 8765
CMD ["node", "server/index.js"]
