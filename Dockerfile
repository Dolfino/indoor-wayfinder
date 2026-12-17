# Estágio 1: Build da aplicação React + Vite
FROM node:24-alpine AS builder

WORKDIR /app

# Copia manifestos de dependências
COPY package*.json ./

# Instala todas as dependências necessárias para o build
RUN npm ci

# Copia todo o código fonte
COPY . .

# Compila para produção gerando a pasta /dist
RUN npm run build
# Only sharp and its production dependencies are needed by the photo encoder.
RUN mkdir /photo_modules && cd node_modules && cp -R sharp @img color color-convert color-name color-string simple-swizzle is-arrayish detect-libc semver /photo_modules/

# Estágio 2: Nginx Alpine de alta performance
FROM nginx:alpine

RUN apk add --no-cache libstdc++
COPY --from=builder /usr/local/bin/node /usr/local/bin/node
COPY --from=builder /photo_modules /app/node_modules
RUN node -e "require('/app/node_modules/sharp')"
COPY server/*.mjs server/initial.json /app/server/
COPY src/assets/luc.json src/assets/db.json src/assets/spaceSuggestions.ts /app/src/assets/
COPY src/utils/survey.ts /app/src/utils/
COPY package.json /app/

# Remove configurações padrão do Nginx
RUN rm -rf /etc/nginx/conf.d/*

# Copia nossa configuração ajustada para SPA e proxy Kubernetes
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copia os arquivos compilados do build anterior
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
