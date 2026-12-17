import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const appRequire = createRequire(new URL('../packages/package.json', import.meta.url));
const { checkPageBudget, resolvePageRoute, resolveRouteEntry } = await import(
  pathToFileURL(appRequire.resolve('@keel-ui/vite-config/budget')).href
);
const { createBundleGraphPlugin } = await import(
  pathToFileURL(appRequire.resolve('@keel-ui/vite-config/plugins')).href
);
const keelViteBin = join(dirname(appRequire.resolve('@keel-ui/vite-config/package.json')), 'bin/keel-vite.mjs');

test('keel-vite budget 覆盖启动动态块、CSS/图片/public 文件且去重，超预算或漏入口时失败', async t => {
  const root = await mkdtemp(join(tmpdir(), 'keel-page-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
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
  const args = [keelViteBin, 'budget', root, '--chunk=bootstrap', '--entry=page'];
  execFileSync(process.execPath, args, { stdio: 'pipe' });
  const report = JSON.parse(await readFile(join(root, 'page-budget.json'), 'utf8'));
  assert.equal(
    report.totals.raw,
    Object.values(files).reduce((sum, value) => sum + Buffer.byteLength(value), 0)
  );
  assert.equal(report.assets.length, Object.keys(files).length);
  assert.throws(() => execFileSync(process.execPath, [...args, '--max-bytes=1'], { stdio: 'pipe' }));
  assert.throws(() => execFileSync(process.execPath, [...args, '--entry=missing'], { stdio: 'pipe' }));
});

test('默认路由按源文件解析，发布门禁拦截重型运行时和缺失压缩产物', async t => {
  const code = `const routes = [
    { path: '/', redirect: '/orders' },
    { path: '/orders', component: () => import('@/views/Orders/index.vue') },
    { path: '/dynamic', component: () => import(somePath) },
  ];`;
  assert.deepEqual(resolvePageRoute(code), { path: '/orders', entry: 'src/views/Orders/index.vue' });
  assert.equal(resolveRouteEntry(code), 'src/views/Orders/index.vue');
  assert.throws(() => resolveRouteEntry(code, '/dynamic'), /DEFAULT_ROUTE_ENTRY/);

  const root = await mkdtemp(join(tmpdir(), 'keel-release-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, '.vite'));
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), '<html></html>');
  const entry = 'assets/entry.js';
  const page = 'assets/page.js';
  await writeFile(join(root, entry), 'export const lang = { monaco: "KEcharts" };');
  await writeFile(join(root, page), 'page');
  await writeFile(
    join(root, '.vite/manifest.json'),
    JSON.stringify({
      'index.html': { isEntry: true, file: entry, dynamicImports: ['page'] },
      page: { file: page, imports: ['index.html'] },
    })
  );
  const plugin = createBundleGraphPlugin();
  plugin.configResolved({ root });
  let json;
  plugin.generateBundle.call(
    { emitFile: file => (json = file.source) },
    {},
    {
      [entry]: { type: 'chunk', fileName: entry, moduleIds: [join(root, 'src/main.ts')] },
      [page]: {
        type: 'chunk',
        fileName: page,
        moduleIds: [join(root, 'src/views/Orders.vue'), '/node_modules/@keel-ui/office-preview/index.js'],
      },
    }
  );
  await writeFile(join(root, '.vite/module-graph.json'), json);
  await assert.rejects(
    checkPageBudget({ root, entries: ['src/views/Orders.vue'], budget: 4000000, release: true }),
    /首屏包含重型运行时/
  );
});
