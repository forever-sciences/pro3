FROM node:22.22.2-bookworm-slim AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM dependencies AS builder
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build:sdk && npm run build

FROM node:22.22.2-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 DATA_DIR=/app/data
RUN groupadd --system --gid 1001 pulse && useradd --system --uid 1001 --gid pulse pulse && mkdir /app/data && chown pulse:pulse /app/data
COPY --from=builder --chown=pulse:pulse /app/.next/standalone ./
COPY --from=builder --chown=pulse:pulse /app/.next/static ./.next/static
COPY --from=builder --chown=pulse:pulse /app/public ./public
USER pulse
EXPOSE 3000
VOLUME /app/data
CMD ["node", "server.js"]
