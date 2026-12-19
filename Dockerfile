FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json packages/shared/
COPY packages/maps/package.json packages/maps/tsconfig.json packages/maps/
COPY packages/agent/package.json packages/agent/tsconfig.json packages/agent/
COPY services/voice-server/package.json services/voice-server/tsconfig.json services/voice-server/
COPY services/api/package.json services/api/tsconfig.json services/api/
COPY services/reminder-worker/package.json services/reminder-worker/tsconfig.json services/reminder-worker/
RUN npm ci
COPY packages/shared/src packages/shared/src
COPY packages/maps/src packages/maps/src
COPY packages/agent/src packages/agent/src
COPY services/voice-server/src services/voice-server/src
COPY services/api/src services/api/src
COPY services/reminder-worker/src services/reminder-worker/src
RUN npm run build

FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/maps/package.json packages/maps/
COPY packages/agent/package.json packages/agent/
COPY services/voice-server/package.json services/voice-server/
COPY services/api/package.json services/api/
COPY services/reminder-worker/package.json services/reminder-worker/
RUN npm ci --omit=dev
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/maps/dist packages/maps/dist
COPY --from=build /app/packages/agent/dist packages/agent/dist
COPY --from=build /app/services/voice-server/dist services/voice-server/dist
EXPOSE 8080
CMD ["node", "services/voice-server/dist/index.js"]
