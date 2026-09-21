FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
# O Coolify injeta NODE_ENV=production como build ARG; sem --include=dev o npm
# pula as devDependencies (vite, tailwind, postcss) e o build falha com exit 127.
RUN npm install --include=dev
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 5173
CMD ["nginx", "-g", "daemon off;"]
