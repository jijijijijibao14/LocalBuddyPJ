FROM node:20-slim AS build
WORKDIR /app

# NOTE: Using `npm install` (not `npm ci`) because the lockfile may drift
# on Windows dev machines with platform-specific optional deps (esbuild, rollup).
# Copy root package files
COPY package.json package-lock.json ./

# Copy workspace manifests before installing dependencies
COPY shared/package.json ./shared/package.json
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
COPY engine/package.json ./engine/package.json

# Install dependencies for all workspaces, including devDependencies
RUN npm install --include=dev

# Edition flag — defaults to community for self-hosted
ARG VITE_EDITION=community
# Optional: override API base URL (leave empty for same-origin via nginx proxy)
ARG VITE_API_URL

COPY . .
# Remove cloud .env.production so Docker builds use same-origin API (nginx proxy)
RUN rm -f .env.production
# Build shared workspace first so backend can resolve @idswyft/shared
RUN npm run build --workspace=@idswyft/shared

# Build frontend and backend
RUN npm run build

# Serve with nginx (non-root)
FROM nginxinc/nginx-unprivileged:alpine
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
