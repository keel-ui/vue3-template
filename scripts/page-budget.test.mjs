import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { resolvePageRoute, resolveRouteEntry } from './check-build-bundle.mjs';
import { checkPageBudget } from './check-page-budget.mjs';
import { createBundleGraphPlugin } from '../packages/vite-plugins/bundleGraph.ts';

test('账单覆盖启动动态块、CSS/图片/public 文件且去重，超预算或漏入口时失败', async () => {
  const root = await mkdtemp(join(tmpdir(), 'keel-page-budget-'));
  try {
    await mkdir(join(root, '.vite'));
    const files = {
      'index.html': '<script src="/app/locale.js"></script>',
      'entry.js': 'entry',
      'boot.js': 'boot',
      'page.js': 'page',
      'style.css': 'style',
      'logo.svg': '<svg/>',
      'locale.js': 'locale',
    };
    for (const [name, value] of Object.entries(files)) await writeFile(join(root, name), value);
    const manifest = {
      'index.html': { isEntry: true, file: 'entry.js', imports: ['boot'] },
      boot: { name: 'bootstrap', file: 'boot.js', css: ['style.css'] },
      page: { file: 'page.js', imports: ['boot'], assets: ['logo.svg'] },
    };
    await writeFile(join(root, '.vite/manifest.json'), JSON.stringify(manifest));
    const script = fileURLToPath(new URL('./check-page-budget.mjs', import.meta.url));
    const args = [script, root, '--chunk=bootstrap', '--entry=page'];
    execFileSync(process.execPath, args, { stdio: 'pipe' });
    const report = JSON.parse(await readFile(join(root, 'page-budget.json'), 'utf8'));
    assert.equal(
      report.totals.raw,
      Object.values(files).reduce((sum, value) => sum + Buffer.byteLength(value), 0)
    );
    assert.equal(report.assets.length, Object.keys(files).length);
    assert.throws(() => execFileSync(process.execPath, [...args, '--max-bytes=1'], { stdio: 'pipe' }));
    assert.throws(() => execFileSync(process.execPath, [...args, '--entry=missing'], { stdio: 'pipe' }));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('源码归属记录恢复合并页面的完整闭包，未知源码继续失败', async () => {
  const root = await mkdtemp(join(tmpdir(), 'keel-page-map-'));
  try {
    await mkdir(join(root, '.vite'));
    await writeFile(join(root, 'index.html'), '');
    await writeFile(join(root, 'shared.js'), 'shared-page');
    await writeFile(
      join(root, '.vite/manifest.json'),
      JSON.stringify({ shared: { isEntry: true, file: 'shared.js' } })
    );
    await writeFile(
      join(root, '.vite/module-graph.json'),
      JSON.stringify({ sources: { 'src/views/Demo/index.vue': ['shared.js'] } })
    );
    const script = fileURLToPath(new URL('./check-page-budget.mjs', import.meta.url));
    execFileSync(process.execPath, [script, root, '--entry=src/views/Demo/index.vue']);
    const report = JSON.parse(await readFile(join(root, 'page-budget.json'), 'utf8'));
    assert.equal(report.totals.raw, Buffer.byteLength('shared-page'));
    assert.throws(() => execFileSync(process.execPath, [script, root, '--entry=unknown'], { stdio: 'pipe' }));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('默认路由按源文件解析，替换示例页面后继续统计新页面，动态路由拒绝猜测', () => {
  const code = `const routes = [
    { path: '/', redirect: '/orders' },
    { path: '/orders', component: () => import('@/views/Orders/index.vue') },
    { path: '/other', component: () => import('../views/Other/index.vue') },
    { path: '/dynamic', component: () => import(somePath) },
  ];`;
  assert.deepEqual(resolvePageRoute(code), { path: '/orders', entry: 'src/views/Orders/index.vue' });
  assert.equal(resolveRouteEntry(code), 'src/views/Orders/index.vue');
  assert.equal(resolveRouteEntry(code, '/other'), 'src/views/Other/index.vue');
  assert.throws(() => resolveRouteEntry(code, '/dynamic'), /DEFAULT_ROUTE_ENTRY/);
  assert.throws(() => resolveRouteEntry(code, '/missing'), /DEFAULT_ROUTE_ENTRY/);
});

test('发布门禁识别默认页面的重型包和缺失压缩文件，独立懒模块和普通词典不计入', async t => {
  const root = await mkdtemp(join(tmpdir(), 'keel-release-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, '.vite'));
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), '<html></html>');
  const entry = 'assets/entry.js';
  const page = 'assets/page.js';
  const lazy = 'assets/engine.js';
  await writeFile(join(root, entry), 'export const lang = { monaco: "KEcharts KOfficePreview" };');
  await writeFile(join(root, page), 'page');
  const manifest = {
    'index.html': { isEntry: true, file: entry, dynamicImports: ['page'] },
    page: { file: page, imports: ['index.html'], dynamicImports: ['lazy'] },
    lazy: { file: lazy },
  };
  await writeFile(join(root, '.vite/manifest.json'), JSON.stringify(manifest));
  const plugin = createBundleGraphPlugin();
  plugin.configResolved({ root });
  const graph = async moduleId => {
    let json;
    const chunk = (fileName, ...moduleIds) => ({ type: 'chunk', fileName, moduleIds });
    plugin.generateBundle.call(
      {
        emitFile: file => {
          json = file.source;
        },
      },
      {},
      {
        [entry]: chunk(entry, join(root, 'src/main.ts')),
        [page]: chunk(page, join(root, 'src/views/Orders.vue'), moduleId),
        [lazy]: chunk(lazy, '/node_modules/@keel-ui/office-preview/dist/index.mjs'),
      }
    );
    await writeFile(join(root, '.vite/module-graph.json'), json);
  };
  const check = () => checkPageBudget({ root, entries: ['src/views/Orders.vue'], budget: 4000000, release: true });
  await assert.rejects(check(), /module-graph/);
  for (const name of ['@keel-ui/office-preview', 'monaco-editor', 'echarts', '@univerjs/core']) {
    await graph(`/project/node_modules/.pnpm/pkg/node_modules/${name}/index.js`);
    await assert.rejects(check(), /首屏包含重型运行时/);
  }
  await graph('/project/node_modules/@keel-ui/echarts-extra/index.js');
  const report = await check();
  assert.ok(!report.assets.some(asset => asset.file === lazy));
  await writeFile(join(root, page), 'x'.repeat(2000));
  await assert.rejects(check(), /page\.js\.(?:gz|br)/);
});
