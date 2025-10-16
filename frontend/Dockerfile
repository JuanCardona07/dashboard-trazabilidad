# Build
FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
# Pasamos la URL para que Vite construya con /api (Nginx hará proxy)
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# Runtime
FROM nginx:1.27-alpine
# Copia el build
COPY --from=build /app/dist /usr/share/nginx/html
# Config de Nginx con fallback y proxy /api -> api:5000
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
