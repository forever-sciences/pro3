# ---------- 第一阶段：构建 ----------
FROM node:20-alpine AS builder

WORKDIR /app

# 优先拷贝依赖清单，利用 Docker 层缓存
COPY package.json package-lock.json* ./

# 有 lock 文件用 npm ci，否则回退 npm install（ci 失败时兜底 install）
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund || npm install --no-audit --no-fund; else npm install --no-audit --no-fund; fi

# 拷贝源码并构建
COPY . .
RUN npm run build

# ---------- 第二阶段：运行 ----------
FROM nginx:alpine

# 拷贝构建产物
COPY --from=builder /app/dist /usr/share/nginx/html

# 拷贝 nginx 配置（含 SSE 反代配置）
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
