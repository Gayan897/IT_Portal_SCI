FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

# Railway injects service variables as Docker build args.
# Vite bakes these into the frontend at build time.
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

FROM nginx:1.27-alpine

ENV PORT=80
ENV NGINX_ENVSUBST_FILTER=PORT

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
