# Stage 1: Build React Frontend (defaults to same-origin /api and /socket.io)
FROM node:20-alpine AS frontend-builder

WORKDIR /app/frontend

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./

ARG VITE_API_URL
ARG VITE_SOCKET_URL
ARG VITE_PORTAL_MODE
ARG VITE_DESK_URL
ARG VITE_ADMIN_URL
ARG VITE_HOD_URL

ENV VITE_API_URL=$VITE_API_URL
ENV VITE_SOCKET_URL=$VITE_SOCKET_URL
ENV VITE_PORTAL_MODE=$VITE_PORTAL_MODE
ENV VITE_DESK_URL=$VITE_DESK_URL
ENV VITE_ADMIN_URL=$VITE_ADMIN_URL
ENV VITE_HOD_URL=$VITE_HOD_URL

RUN npm run build

# Stage 2: Build NestJS Backend
FROM node:20-alpine AS backend-builder

WORKDIR /app/backend

COPY backend/package*.json ./
RUN npm ci

COPY backend/ ./
RUN npm run build

# Stage 3: Combined Production Runner (serves Frontend SPA + /api + /socket.io on one port)
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

COPY --from=backend-builder /app/backend/dist ./backend/dist
COPY --from=backend-builder /app/backend/src/data ./backend/src/data
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist
COPY --from=frontend-builder /app/frontend/src/data/staff-directory.json ./frontend/src/data/staff-directory.json

EXPOSE 3000

CMD ["node", "backend/dist/main"]
