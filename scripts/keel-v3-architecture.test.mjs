import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = resolve(import.meta.dirname, '..');

test('Keel UI v3 轻量化工程底座契约：构建插件与微应用运行时统一收敛至 @keel-ui/* 工程包', async () => {
  assert.equal(existsSync(resolve(repoRoot, 'packages/vite-plugins')), false, '公共构建插件已收敛至 @keel-ui/vite-config');
  assert.equal(existsSync(resolve(repoRoot, 'packages/src/runtime')), false, '微应用生命周期已收敛至 @keel-ui/app-runtime');
  assert.equal(existsSync(resolve(repoRoot, 'packages/src/polyfills')), false, 'Chrome 90 Polyfill 已收敛至 @keel-ui/app-runtime');

  const viteConfig = await readFile(resolve(repoRoot, 'packages/vite.config.ts'), 'utf8');
  assert.match(viteConfig, /@keel-ui\/vite-config/, 'packages/vite.config.ts 应使用 @keel-ui/vite-config');
  assert.doesNotMatch(viteConfig, /createKeelUiPlugin|keelComponentsIsolation|keelRootEntry|keelDevOptimizer/);
  assert.doesNotMatch(viteConfig, /@keel-ui\/components\/vite/);
  assert.doesNotMatch(viteConfig, /@formily\/(core|vue|antdv)/);
});

test('Keel UI v3 依赖契约：对齐 ^3.0.0 领域包与五大工程基础包且零直接依赖 @formily/*', async () => {
  const rootPkg = JSON.parse(await readFile(resolve(repoRoot, 'package.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(resolve(repoRoot, 'packages/package.json'), 'utf8'));
  const deps = pkg.dependencies ?? {};
  const devDeps = pkg.devDependencies ?? {};
  const rootDevDeps = rootPkg.devDependencies ?? {};

  for (const name of ['@keel-ui/app-runtime', '@keel-ui/components', '@keel-ui/hooks', '@keel-ui/tokens', '@keel-ui/utils']) {
    assert.ok(deps[name], `packages/package.json 缺少 v3 依赖 ${name}`);
    assert.match(deps[name], /^\^?3\./, `${name} 版本应为 3.x，实际为 ${deps[name]}`);
  }

  for (const name of ['@keel-ui/tsconfig', '@keel-ui/vite-config']) {
    assert.ok(devDeps[name], `packages/package.json 缺少工程基础包 ${name}`);
    assert.match(devDeps[name], /^\^?3\./, `${name} 版本应为 3.x，实际为 ${devDeps[name]}`);
  }

  for (const name of ['@keel-ui/eslint-config', '@keel-ui/orval-config']) {
    assert.ok(rootDevDeps[name], `根 package.json 缺少工程基础包 ${name}`);
    assert.match(rootDevDeps[name], /^\^?3\./, `${name} 版本应为 3.x，实际为 ${rootDevDeps[name]}`);
  }

  for (const legacy of ['@formily/core', '@formily/vue', '@formily/antdv']) {
    assert.equal(deps[legacy], undefined, `v3 不再直接依赖 ${legacy}`);
  }
});

if (existsSync(resolve(repoRoot, 'scripts/create-microapp.mjs'))) {
  test('脚手架拦截无效目录和端口，默认不更新依赖，显式更新覆盖根与子包', async t => {
    const root = await mkdtemp(resolve(tmpdir(), 'keel-template-boundary-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const template = resolve(root, 'template');
    const script = resolve(template, 'scripts/create-microapp.mjs');
    await mkdir(resolve(template, 'scripts'), { recursive: true });
    await mkdir(resolve(template, 'packages'));
    await copyFile(resolve(repoRoot, 'scripts/create-microapp.mjs'), script);
    for (const file of ['package.json', 'packages/package.json']) {
      await copyFile(resolve(repoRoot, file), resolve(template, file));
    }
    const run = (...args) => execFileSync(process.execPath, [script, '--skip-skills', ...args], {
      cwd: template, stdio: 'pipe', timeout: 10000, env: { ...process.env, PATH: root },
    });
    assert.throws(() => run('--name', '../escaped'), /无效项目名/);
    assert.throws(() => run('--port', '65536'), /端口必须/);
    assert.throws(() => run('--target-dir', resolve(template, 'nested')), /模板内部/);
    assert.throws(() => run('--name'), /缺少参数值/);
    run('--name', 'stable', '--target-dir', root);
    const versions = async (app, file) => {
      const pkg = JSON.parse(await readFile(resolve(root, app, file), 'utf8'));
      return { ...pkg.dependencies, ...pkg.devDependencies };
    };
    assert.deepEqual(await versions('stable', 'package.json'), await versions('template', 'package.json'));
    if (process.platform === 'win32') return;
    await writeFile(resolve(root, 'npm'), `#!/bin/sh
echo '["3.0.0","3.0.8","4.0.0","3.1.0-beta.1"]'
`, {mode: 0o755});
    await writeFile(resolve(root, 'pnpm'), '#!/bin/sh\nexit 0\n', {mode: 0o755});
    run('--name', 'updated', '--target-dir', root, '--latest-deps');
    const workspace = await versions('updated', 'package.json');
    const app = await versions('updated', 'packages/package.json');
    for (const name of ['eslint-config','orval-config']) assert.equal(workspace['@keel-ui/'+name], '^3.0.8');
    for (const name of ['app-runtime','vite-config','tsconfig']) assert.equal(app['@keel-ui/'+name], '^3.0.8');
    assert.equal(app['@keel-ui/components'], (await versions('stable','packages/package.json'))['@keel-ui/components']);
  });
}
