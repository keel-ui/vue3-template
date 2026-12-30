# syntax=docker/dockerfile:1

FROM node:24.24.0-bookworm-slim AS builder
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/package.json ./packages/
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
# 仅下载依赖时可选挂载私有源认证（公网 npmjs 零配置即可直接构建；私有源按需传 --secret id=pnpm_auth,...）。
RUN --mount=type=secret,id=pnpm_auth,target=/root/.config/pnpm/auth.ini,required=false pnpm fetch
RUN --network=none HUSKY=0 pnpm install --offline --frozen-lockfile

COPY packages/ ./packages/
ARG BUILD_MODE=micro
ARG VITE_BROWSER_TARGET=chrome90
RUN --network=none case "$BUILD_MODE" in \
      micro) pnpm build ;; \
      standalone) pnpm build:standalone ;; \
      *) echo "BUILD_MODE must be micro or standalone" >&2; exit 1 ;; \
    esac

# 从启动样式的实际 URL 获取资源前缀，避免复制 Vite 的 base 计算逻辑。
RUN --network=none <<'NODE'
#!/usr/bin/env node
const fs = require('node:fs');
const manifest = JSON.parse(fs.readFileSync('packages/dist/.vite/manifest.json', 'utf8'));
const css = manifest['src/styles/entry.css'].file;
const html = fs.readFileSync('packages/dist/index.html', 'utf8');
const href = [...html.matchAll(/\bhref=["']([^"']+)["']/g)].find(match => match[1].endsWith(css))?.[1];
const base = href?.slice(0, -css.length);
if (!base || !/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base) || (base === '/') !== (process.env.BUILD_MODE === 'standalone')) {
  throw new Error('无效的部署前缀，请核对构建模式和启动样式 URL');
}

fs.mkdirSync('/site' + base, { recursive: true });
fs.cpSync('packages/dist', '/site' + base, {
  recursive: true,
  filter: path => !path.endsWith('/.vite') && !path.endsWith('/page-budget.json'),
});
const redirect = base === '/' ? '' :
  `location = ${base.slice(0, -1)} { return 308 ${base}$is_args$args; }`;
fs.writeFileSync('/app/default.conf', `server {
  listen 3100;
  server_name _;
  root /srv/site;
  absolute_redirect off;
  gzip_static on;
  gzip_vary on;
  add_header Cache-Control "no-cache";

  ${redirect}
  location ~ ^/api(?:/|$) { return 404; }
  location ~ /\\. { return 404; }
  location ^~ ${base}assets/ {
    try_files $uri =404;
    add_header Cache-Control "public, max-age=31536000, immutable";
  }
  location ~ \\.[^/]+$ { try_files $uri =404; }
  location ${base} { try_files $uri ${base}index.html; }
  ${base === '/' ? '' : 'location / { return 404; }'}
}
`);
NODE

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY --from=builder /site/ /srv/site/
COPY --from=builder /app/default.conf /etc/nginx/conf.d/default.conf
RUN nginx -t
EXPOSE 3100
