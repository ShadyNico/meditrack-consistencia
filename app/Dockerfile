# ---------- etapa 1: compilación TypeScript ----------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---------- etapa 2: imagen de ejecución ----------
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p logs && chown -R node:node /app
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
