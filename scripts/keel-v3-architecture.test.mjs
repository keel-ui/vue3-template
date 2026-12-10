import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = resolve(import.meta.dirname, '..');

test('Keel UI v3 零 Vite 隔离插件架构契约：仅保留 qiankun 样式复用插件', async () => {
  const pluginFiles = await readdir(resolve(repoRoot, 'packages/vite-plugins'));
  const legacyKeelPlugins = pluginFiles.filter(name => /^keel/i.test(name));
  assert.deepEqual(legacyKeelPlugins, [], `v3 不应残留历史 Keel Vite 插件: ${legacyKeelPlugins.join(', ')}`);
  assert.ok(pluginFiles.includes('qiankunCssReuse.ts'), '必须保留 qiankunCssReuse.ts 插件');

  const viteConfig = await readFile(resolve(repoRoot, 'packages/vite.config.ts'), 'utf8');
  assert.doesNotMatch(viteConfig, /createKeelUiPlugin|keelComponentsIsolation|keelRootEntry|keelDevOptimizer/);
  assert.doesNotMatch(viteConfig, /@formily\/(core|vue|antdv)/);
});

test('Keel UI v3 依赖契约：对齐 ^3.0.0 领域包且零直接依赖 @formily/*', async () => {
  const pkg = JSON.parse(await readFile(resolve(repoRoot, 'packages/package.json'), 'utf8'));
  const deps = pkg.dependencies ?? {};

  for (const name of ['@keel-ui/components', '@keel-ui/hooks', '@keel-ui/tokens', '@keel-ui/utils']) {
    assert.ok(deps[name], `packages/package.json 缺少 v3 依赖 ${name}`);
    assert.match(deps[name], /^\^?3\./, `${name} 版本应为 3.x，实际为 ${deps[name]}`);
  }

  for (const legacy of ['@formily/core', '@formily/vue', '@formily/antdv']) {
    assert.equal(deps[legacy], undefined, `v3 不再直接依赖 ${legacy}`);
  }
});
