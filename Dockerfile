FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma/

RUN npm install --omit=dev && npx prisma generate

COPY src ./src/
COPY migrations ./migrations/

EXPOSE 3000

CMD ["node", "src/index.js"]
