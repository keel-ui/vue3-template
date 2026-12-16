import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import qiankun from 'vite-plugin-qiankun';
import { viteMockServe } from 'vite-plugin-mock';
import { resolve } from 'node:path';
import { createBundleGraphPlugin } from './vite-plugins/bundleGraph.ts';
import { createQiankunCssReusePlugin } from './vite-plugins/qiankunCssReuse.ts';

// 主应用在开发模式加载子应用时也需要接入 HMR。
const useDevMode = true;

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, import.meta.dirname);
  const subAppName = env.VITE_SUB_APP_NAME;
  const activeRule = env.VITE_ACTIVE_RULE || `/${subAppName}`;
  const apiBase = env.VITE_API_BASE_URL || '/api';
  const proxyTarget = env.VITE_PROXY_TARGET || 'http://localhost:3000';
  const isProd = command === 'build';
  const browserTarget = env.VITE_BROWSER_TARGET || 'chrome90';
  if (browserTarget !== 'chrome90' && browserTarget !== 'baseline-widely-available') {
    throw new Error('VITE_BROWSER_TARGET 仅支持 chrome90 或 baseline-widely-available');
  }

  // 判断是否独立部署
  const isStandalone = env.VITE_STANDALONE_DEPLOY === 'true';

  // 生产环境：独立部署时使用根路径 '/'，集成到主应用时使用去掉 subApp/ 前缀的子应用路径
  // 本地开发环境：统一使用完整 activeRule 路径作为 base，使本地 URL 与线上主应用菜单路由完全一致
  const cleanActiveRule = (activeRule || '').replace(/^\//, '').replace(/^subApp\//, '');
  const normalizeBase = (rule: string) => {
    const withLeading = rule.startsWith('/') ? rule : `/${rule}`;
    return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  };
  const base = isProd ? (!isStandalone ? `/${cleanActiveRule}/` : '/') : normalizeBase(activeRule);

  return {
    base,
    plugins: [
      createBundleGraphPlugin(),
      createQiankunCssReusePlugin(import.meta.dirname),
      vue(),
      // 独立构建仍可作为子应用嵌入，继续向宿主暴露同一组生命周期。
      qiankun(subAppName, { useDevMode }),
      viteMockServe({
        mockPath: 'mock',
        enable: !isProd,
        logger: true,
        watchFiles: true,
      }),
      // 本地开发独立运行时，提供真实 Set-Cookie 响应以支持 HttpOnly 会话 Cookie 同步与清除
      {
        name: 'dev-auth-sync',
        apply: 'serve' as const,
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url === '/__dev_auth/set-cookie' && req.method === 'POST') {
              let body = '';
              req.on('data', (chunk: Buffer) => {
                body += chunk;
              });
              req.on('end', () => {
                try {
                  const data = JSON.parse(body || '{}');
                  const cookie = (data.cookie || '').trim();
                  if (cookie) {
                    const cookieHeaders = cookie
                      .split(';')
                      .map((c: string) => c.trim())
                      .filter(Boolean)
                      .map((c: string) => `${c}; Path=/; SameSite=Lax`);
                    res.setHeader('Set-Cookie', cookieHeaders);
                  } else {
                    res.setHeader('Set-Cookie', [
                      'SESSION=; Path=/; Max-Age=0',
                      'satoken=; Path=/; Max-Age=0',
                      'JSESSIONID=; Path=/; Max-Age=0',
                    ]);
                  }
                  res.writeHead(200, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ success: true, message: 'Cookie updated successfully' }));
                } catch (err) {
                  res.writeHead(500, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ success: false, error: err instanceof Error ? err.message : '无效请求' }));
                }
              });
              return;
            }
            next();
          });
        },
      },
      // 本地开发独立运行时，访问根路径或 /login 自动重定向至完整微应用 base
      {
        name: 'dev-root-redirect',
        apply: 'serve' as const,
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const rawUrl = req.url || '';
            const pathname = rawUrl.split('?')[0];
            const queryString = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?')) : '';
            if (pathname === '/' || pathname === '') {
              res.writeHead(302, {
                Location: `${base}${queryString}`,
                'Access-Control-Allow-Origin': '*',
              });
              res.end();
              return;
            }
            if (pathname === '/login' || pathname === '/login/') {
              res.writeHead(302, {
                Location: `${base}login${queryString}`,
                'Access-Control-Allow-Origin': '*',
              });
              res.end();
              return;
            }
            next();
          });
        },
      },
    ],
    resolve: {
      alias: {
        '@': resolve(import.meta.dirname, 'src'),
        '@api': resolve(import.meta.dirname, 'src/api'),
        '@components': resolve(import.meta.dirname, 'src/components'),
        '@views': resolve(import.meta.dirname, 'src/views'),
        '@utils': resolve(import.meta.dirname, 'src/utils'),
        '@types': resolve(import.meta.dirname, 'src/types'),
        '@hooks': resolve(import.meta.dirname, 'src/hooks'),
        '@store': resolve(import.meta.dirname, 'src/store'),
        '@styles': resolve(import.meta.dirname, 'src/styles'),
      },
      // 本地 link 组件库时统一使用微应用的单例依赖，避免主题和上下文失效
      dedupe: ['vue', 'vue-router', 'pinia', 'dayjs', 'ant-design-vue', '@ant-design/icons-vue'],
    },
    css: {
      preprocessorOptions: {
        less: {
          additionalData: `@import (reference) "@/styles/variables.less";`,
          javascriptEnabled: true,
        },
      },
    },
    server: {
      port: 8081,
      host: '0.0.0.0',
      cors: true,
      origin: 'http://localhost:8081',
      headers: {
        'Access-Control-Allow-Origin': '*',
      },
      proxy: {
        [apiBase]: {
          target: proxyTarget,
          changeOrigin: true,
          cookieDomainRewrite: 'localhost',
          cookiePathRewrite: '/',
          // rewrite: (path) => path.replace(new RegExp(`^${apiBase}`), '')
        },
      },
    },
    // 依赖预构建优化（仅影响开发启动速度）
    optimizeDeps: {
      force: false,
      // 限制扫描范围为 src/，避免 Vite 扫描 dist 等构建产物
      entries: ['src/**/*.{vue,ts,tsx,js,jsx}'],
      // v3 组件库采用原生 ESM + 领域分包，无需额外隔离插件，保留基础 CJS -> ESM 预构建兼容。
      include: ['axios', 'ant-design-vue'],
      needsInterop: ['xe-utils'],
      // 其他包仍可排除；组件库不排除
      // exclude: ['@keel-ui/hooks', '@keel-ui/theme', '@keel-ui/utils'],
      exclude: ['@/api/generated/quality'],
    },
    build: {
      // 默认保留 Chrome 90。未覆盖 cssTarget 时 Vite 会沿用解析后的 JS 目标。
      target: browserTarget,
      // 按导入图拆包，保留页面与重型引擎的动态边界。
      cssCodeSplit: true,
      manifest: true,
      // 关闭 Vite modulepreload polyfill，避免额外 legacy 入口代码；保留必要的预加载清单。
      modulePreload: { polyfill: false },
    },
  };
});
