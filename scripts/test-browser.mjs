import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const packages = resolve(import.meta.dirname, '../packages');
const requireApp = createRequire(join(packages, 'package.json'));
const { loadEnv } = requireApp('vite');
const { resolvePageRoute } = await import(pathToFileURL(requireApp.resolve('@keel-ui/vite-config/budget')).href);
const origin = 'http://127.0.0.1:4173';
const { values } = parseArgs({
  options: {
    'dist-root': { type: 'string' },
    'extra-path': { type: 'string', multiple: true },
  },
});
const primaryRoute = process.env.BROWSER_TEST_PATH
  ? { path: process.env.BROWSER_TEST_PATH }
  : resolvePageRoute(
      await readFile(join(packages, 'src/router/index.ts'), 'utf8'),
      process.env.DEFAULT_ROUTE_PATH,
      process.env.DEFAULT_ROUTE_ENTRY
    );
const routes = [primaryRoute];
for (const extraPath of values['extra-path'] || []) {
  if (!routes.some(route => route.path === extraPath)) routes.push({ path: extraPath });
}
for (const route of routes) {
  assert.match(route.path, /^\/(?!\/)[^?#]*$/, '请用 BROWSER_TEST_PATH 或 --extra-path 指定应用内可直接访问的页面路径');
}
const createRouteContext = route => ({
  path: route.path,
  demo: route.entry === 'src/views/Demo/index.vue',
  deepLink: route.path + '?source=browser#first',
});
const modes = ['production.standalone', 'production'];

async function checkPage(page, { demo }) {
  await page.locator('.micro-app').waitFor({ state: 'attached' });
  if (!demo) return false;
  const table = page.locator('.table-container-demo');
  await table.getByText('张三', { exact: true }).first().waitFor();
  await table.getByText('赵六', { exact: true }).first().waitFor();
  // 校验分页汇总与页容量控件渲染正常
  await table.getByText(/共\s*4\s*条/).first().waitFor();
  const view = table.getByRole('button', { name: '查看', exact: true });
  assert.ok(await view.first().isDisabled());
  await view.nth(1).click();
  await page.getByText('查看：李四', { exact: true }).first().waitFor();
  await page.getByText('企业', { exact: true }).click();
  const company = page.getByText('公司名称', { exact: true });
  await company.waitFor();
  await page.getByText('个人', { exact: true }).click();
  await company.waitFor({ state: 'hidden' });
  return true;
}

async function checkEnglish(page, { demo }) {
  await page.locator('.micro-app[lang="en-US"]').waitFor();
  if (!demo) return;
  await page.getByText('Company', { exact: true }).waitFor();
  await page.locator('.table-container-demo').getByText('Gender', { exact: true }).first().waitFor();
}

async function checkTraditionalChinese(page, { demo }) {
  await page.locator('.micro-app[lang="zh-TW"]').waitFor();
  if (!demo) return;
  await page.getByText('企業', { exact: true }).waitFor();
  await page.locator('.table-container-demo').getByText('性別', { exact: true }).first().waitFor();
}

async function checkStandalone(page, showLayout, route) {
  const demoRan = await checkPage(page, route);
  if (route.demo) assert.equal(demoRan, true, 'Demo 分支断言必须实际执行');
  assert.equal(page.url(), origin + route.deepLink);
  if (!showLayout) return;
  await page.locator('.main-layout').waitFor();
  await page.locator('.locale-dropdown-trigger').click();
  await page.getByText('English', { exact: true }).click();
  if (route.path !== '/login') await page.getByRole('button', { name: '确认并重新加载' }).click();
  await checkEnglish(page, route);
  assert.equal(page.url(), origin + route.deepLink);
}

async function checkEmbedded(page, appName, routerBase, route) {
  // 调用构建插件真实发布的 Promise 包装器，生命周期缺失或悬挂时给出有限等待时间。
  const lifecycle = (hook, props = {}) =>
    page.evaluate(
      async ({ appName, hook, props }) => {
        const container = document.querySelector('#portal');
        await Promise.race([
          window[appName][hook](props ? { ...props, container } : {}),
          new Promise((_, reject) => setTimeout(() => reject(new Error(`${hook} 超时`)), 15000)),
        ]);
      },
      { appName, hook, props }
    );
  const emit = (type, path) =>
    page.evaluate(
      ({ type, detail }) => {
        window.dispatchEvent(new CustomEvent(type, { detail }));
      },
      { type, detail: { appName, path } }
    );
  const checkStyles = async disabled => {
    const state = await page.evaluate(() => ({
      hostRoot: document.querySelector('body > #app').textContent,
      host: document.querySelector('#host-style').disabled,
      child: document.querySelector('#child-style').disabled,
      hostPrimary: document.documentElement.style.getPropertyValue('--keel-color-primary-6'),
      hostVxe: document.documentElement.style.getPropertyValue('--vxe-ui-font-primary-color'),
      hostLanguage: document.documentElement.lang,
      savedTheme: localStorage.getItem('micro_theme_v1'),
    }));
    assert.deepEqual(state, {
      hostRoot: '门户',
      host: false,
      child: disabled,
      hostPrimary: 'host',
      hostVxe: 'host',
      hostLanguage: 'zh-CN',
      savedTheme: null,
    });
  };
  const initial = {
    routerBase,
    locale: 'zh-CN',
    localeRevision: 1,
    themeConfig: { token: { colorPrimary: '#34781f' }, mode: { dark: false, compact: false } },
  };
  await lifecycle('bootstrap');
  // 没有 container 时，不能回退到 document 抢占门户的同名 #app。
  await assert.rejects(lifecycle('mount', null), /container|容器/i);
  assert.equal(await page.locator('body > #app').textContent(), '门户');
  await lifecycle('mount', initial);
  const demoRan = await checkPage(page, route);
  if (route.demo) assert.equal(demoRan, true, '门户模式 Demo 分支断言必须实际执行');
  assert.equal(page.url(), origin + routerBase + route.deepLink);
  assert.equal(await page.locator('.main-layout').count(), 0);
  const primary = () =>
    page.locator('#portal #app').evaluate(el => el.style.getPropertyValue('--keel-color-primary-6'));
  assert.equal(await primary(), '#34781f');
  await lifecycle('update', {
    locale: 'zh-TW',
    localeRevision: 2,
    themeConfig: { token: { colorPrimary: '#98401d' }, mode: { dark: true, compact: true } },
  });
  await checkTraditionalChinese(page, route);
  await lifecycle('update', {
    locale: 'en-US',
    localeRevision: 3,
    themeConfig: { token: { colorPrimary: '#98401d' }, mode: { dark: true, compact: true } },
  });
  await lifecycle('update', { locale: 'zh-CN', localeRevision: 1 });
  await checkEnglish(page, route);
  assert.equal(await primary(), '#98401d');
  assert.equal(await page.locator('#portal #app').getAttribute('data-keel-theme'), 'dark');
  assert.equal(await page.locator('#portal #app').getAttribute('data-vxe-ui-theme'), 'dark');

  const next = route.demo ? '/login' : route.path + '?source=host';
  await emit('microapp-route-sync', routerBase + next);
  await page.waitForURL(origin + routerBase + next);
  if (route.demo) await page.locator('.login-container').waitFor();
  await emit('microapp-route-sync', routerBase + route.deepLink);
  await page.waitForURL(origin + routerBase + route.deepLink);
  await checkEnglish(page, route);
  assert.equal(page.url(), origin + routerBase + route.deepLink);
  await emit('qiankun-app-deactivate');
  await checkStyles(true);
  await emit('qiankun-app-activate');
  await checkStyles(false);
  await lifecycle('unmount');
  await emit('qiankun-app-activate');
  await checkStyles(true);
  assert.equal(await page.locator('#portal #app .micro-app').count(), 0);
  await lifecycle('mount', initial);
  await checkStyles(false);
  await checkPage(page, route);
  assert.equal(await primary(), '#34781f');
  await lifecycle('unmount');
  await checkStyles(true);
}

async function checkBuild(browser, directory, mode, route) {
  const embedded = mode === 'production';
  const env = loadEnv(mode, packages);
  const appName = env.VITE_SUB_APP_NAME;
  const routerBase = embedded ? (env.VITE_ACTIVE_RULE || '/' + appName).replace(/\/+$/, '') : '';
  const base = routerBase.replace(/^\/subApp\//, '/') + '/';
  let html = await readFile(join(directory, 'index.html'), 'utf8');
  const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+\.css)">/g)];
  assert.equal(styles.length, 1, 'HTML 应只包含一份公共样式');
  const [[link, cssPath]] = styles;
  assert.ok(cssPath.startsWith(base + 'assets/'), `公共样式前缀错误 ${cssPath}`);
  if (embedded) {
    // 模拟门户将子应用 CSS 内联到自己的容器，保留原 HTML 中的入口脚本和生命周期。
    const css = await readFile(join(directory, cssPath.slice(base.length)), 'utf8');
    html = html
      .replace(link, '')
      .replace(
        '<body>',
        () => `<body>
      <div id="app" hidden>门户</div>
      <style id="host-style">.vxe-table-host { display: block; }</style>
      <section id="portal" style="height: 100%">
        <style id="child-style">${css}</style>`
      )
      .replace('</body>', '</section></body>');
  }

  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
  const errors = [];
  let cssRequests = 0;
  let documents = 0;
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.stack));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  try {
    // 所有请求由 Playwright 从这次构建的目录响应，无需开放端口或访问真实门户服务。
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.hostname === 'gw.alipayobjects.com' && request.resourceType() === 'image') {
        return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
      }
      if (url.origin === origin) {
        if (request.isNavigationRequest()) {
          documents++;
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
        }
        if (url.pathname === cssPath) cssRequests++;
        if (url.pathname.startsWith(base)) {
          const path = join(directory, url.pathname.slice(base.length));
          if (existsSync(path)) return route.fulfill({ path });
        }
      }
      errors.push(`缺失资源 ${url}`);
      return route.abort();
    });
    if (embedded)
      await page.addInitScript(() => {
        window.proxy = window;
        window.__POWERED_BY_QIANKUN__ = true;
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.setProperty('--keel-color-primary-6', 'host');
          document.documentElement.style.setProperty('--vxe-ui-font-primary-color', 'host');
        });
      });
    await page.goto(origin + routerBase + route.deepLink);
    const showLayout = !embedded && env.VITE_STANDALONE_LAYOUT === 'true';
    if (embedded) await checkEmbedded(page, appName, routerBase, route);
    else await checkStandalone(page, showLayout, route);
    assert.equal(documents, showLayout && route.path !== '/login' ? 2 : 1, '登录页与门户原地切换语言，其余独立页面重载一次');
    assert.equal(cssRequests, embedded ? 0 : documents, '公共样式请求次数异常');
    assert.deepEqual(errors, []);
    console.log(`✓ ${mode} ${appName} (${route.path}) 浏览器验收通过`);
  } catch (error) {
    console.error(mode, route.path, page.url(), errors);
    throw error;
  } finally {
    await page.close();
  }
}

const existing = values['dist-root'];
const root = existing ? resolve(existing) : await mkdtemp(join(tmpdir(), 'keel-browser-'));
try {
  if (!existing) {
    const vite = resolve(requireApp.resolve('vite/package.json'), '../bin/vite.js');
    for (const mode of modes) {
      execFileSync(process.execPath, [vite, 'build', '--mode', mode, '--outDir', join(root, mode)], {
        cwd: packages,
        stdio: 'inherit',
      });
    }
  }
  const localChrome = !existsSync(chromium.executablePath()) && existsSync('/Applications/Google Chrome.app');
  const browser = await chromium.launch({ channel: localChrome ? 'chrome' : undefined });
  console.log(`Browser: Chromium ${browser.version()}${localChrome ? ' (local chrome)' : ' (Playwright managed)'}`);
  try {
    if (!process.env.BROWSER_TEST_PATH) {
      assert.equal(primaryRoute.path, '/table', '默认路由应解析至 /table');
      assert.equal(primaryRoute.entry, 'src/views/Demo/index.vue', '默认路由入口应解析至 src/views/Demo/index.vue');
    }
    for (const route of routes) {
      const routeContext = createRouteContext(route);
      for (const mode of modes) await checkBuild(browser, join(root, mode), mode, routeContext);
    }
  } finally {
    await browser.close();
  }
} finally {
  if (!existing) await rm(root, { recursive: true, force: true });
}
