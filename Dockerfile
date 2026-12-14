FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY index.html styles.css script.js server.js ./

EXPOSE 3000
CMD ["node", "server.js"]
