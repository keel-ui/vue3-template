import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createQiankunCssReusePlugin } from '../packages/vite-plugins/qiankunCssReuse.ts';
import { createBundleGraphPlugin } from '../packages/vite-plugins/bundleGraph.ts';

/** 直接使用应用安装的 Vite，避免在仓库根目录再安装另一份。 */
const appRequire = createRequire(new URL('../packages/package.json', import.meta.url));
const { build } = await import(pathToFileURL(appRequire.resolve('vite')).href);

test('开发入口保留微应用路径，样式源缺失时拒绝构建', () => {
  const plugin = createQiankunCssReusePlugin('/project');
  plugin.configResolved({ base: '/subApp/finance/' });
  const [link] = plugin.transformIndexHtml.handler('', {});
  assert.equal(link.attrs.href, '/subApp/finance/src/styles/entry.css');
  assert.throws(() => plugin.transformIndexHtml.handler('', { bundle: {} }), /启动样式/);
  const bundle = {
    entry: { type: 'asset', originalFileNames: ['src/styles/entry.css'], fileName: 'initial.css' },
    page: { type: 'chunk', fileName: 'page.js', viteMetadata: { importedCss: new Set(['initial.css']) } },
  };
  assert.throws(() => plugin.transformIndexHtml.handler('', { bundle }), /再次导入/);
});

test('双模式构建确保公共样式只归 HTML，动态页面保留独立样式', async t => {
  const root = await mkdtemp(join(tmpdir(), 'keel-style-entry-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'src/styles'), { recursive: true });
  await writeFile(
    join(root, 'index.html'),
    '<html><head></head><body><script type="module" src="/src/main.js"></script></body></html>'
  );
  await writeFile(join(root, 'src/styles/entry.css'), '.initial { color: red }');
  await writeFile(
    join(root, 'src/main.js'),
    "export const value = 'app'; window.openPage = () => import('./page.js');"
  );
  await writeFile(
    join(root, 'src/page.js'),
    "import { value } from './main.js'; import './page.css'; export default value;"
  );
  await writeFile(join(root, 'src/page.css'), '.lazy { color: blue }');

  for (const base of ['/finance/', '/']) {
    const { output } = await build({
      root,
      configFile: false,
      base,
      logLevel: 'silent',
      plugins: [createQiankunCssReusePlugin(root), createBundleGraphPlugin()],
      build: { target: 'chrome90', cssTarget: 'chrome90', manifest: true, write: false },
    });
    const source = name => output.find(asset => asset.fileName === name)?.source;
    const manifest = JSON.parse(source('.vite/manifest.json'));
    const entry = manifest['src/styles/entry.css'].file;
    const page = manifest['src/page.js'];
    assert.equal(source('index.html').split(`href="${base}${entry}"`).length, 2);
    assert.equal(page.css.length, 1);
    assert.doesNotMatch(source(page.css[0]), /\.initial/);
    assert.match(source(page.css[0]), /\.lazy/);
    assert.match(source(entry), /\.initial/);
    assert.ok(output.every(asset => asset.type !== 'chunk' || !asset.code.includes(entry)));
    const graph = JSON.parse(source('.vite/module-graph.json'));
    assert.deepEqual(graph.sources['src/page.js'], [page.file]);
  }
});
