FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/gateway/package.json apps/gateway/package.json
RUN npm ci
COPY apps/api apps/api
RUN npm run build -w @grievance/api
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["npm", "start"]
