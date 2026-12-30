import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = resolve(import.meta.dirname, '..');

/**
 * 解析标准 SemVer 声明的主/次/修订号，避免脆弱的正则硬编码在次版本升级（如 1.9.0 -> 1.10.0）时误报。
 *
 * @param {unknown} rawSpec 版本范围声明
 * @returns {[number, number, number] | null}
 */
function parseSimpleSemver(rawSpec) {
  const match = /^[~^]?v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/.exec(String(rawSpec ?? '').trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * 校验版本声明处于指定主版本且不低于最低基线（major === expectedMajor && version >= minTuple）。
 *
 * @param {unknown} rawSpec 版本声明
 * @param {number} expectedMajor 期望主版本
 * @param {[number, number, number]} minTuple 最低版本元组
 * @param {string} message 断言提示
 */
function assertSameMajorAtLeast(rawSpec, expectedMajor, minTuple, message) {
  const tuple = parseSimpleSemver(rawSpec);
  assert.ok(tuple, `${message}（无法解析版本声明: ${String(rawSpec)}）`);
  assert.equal(tuple[0], expectedMajor, `${message}（实际为 ${String(rawSpec)}）`);
  const cmp = tuple[1] - minTuple[1] || tuple[2] - minTuple[2];
  assert.ok(cmp >= 0, `${message}（实际为 ${String(rawSpec)}）`);
}

/**
 * 逐包校验微应用依赖清单是否符合目标 Keel UI v4 兼容组合（区分 UI 底座 4.x 与 v3-foundation 工程层 3.x）。
 *
 * @param {Record<string, any>} rootPkg 根 package.json
 * @param {Record<string, any>} appPkg packages/package.json
 */
export function assertV4DependencyMatrix(rootPkg, appPkg) {
  const deps = appPkg.dependencies ?? {};
  const devDeps = appPkg.devDependencies ?? {};
  const rootDevDeps = rootPkg.devDependencies ?? {};

  // 1. UI 承载元包与 Antdv Next 底座（严格 v4 组合，禁止混入旧底座）
  assertSameMajorAtLeast(deps['@keel-ui/components'], 4, [4, 0, 0], '@keel-ui/components 应为 4.x');
  assertSameMajorAtLeast(deps['antdv-next'], 1, [1, 9, 0], 'antdv-next 应满足 ^1.9.0 及以上 1.x');
  assertSameMajorAtLeast(deps['@antdv-next/icons'], 1, [1, 1, 2], '@antdv-next/icons 应满足 ^1.1.2 及以上 1.x');
  assertSameMajorAtLeast(deps.dayjs, 1, [1, 11, 23], 'dayjs 应满足 ^1.11.23 及以上 1.x');

  for (const legacy of ['ant-design-vue', '@ant-design/icons-vue', '@formily/core', '@formily/vue', '@formily/antdv']) {
    assert.equal(deps[legacy], undefined, `v4 工程禁止直接依赖 ${legacy}`);
    assert.equal(devDeps[legacy], undefined, `v4 工程 devDependencies 禁止依赖 ${legacy}`);
    assert.equal(rootDevDeps[legacy], undefined, `v4 工程根 devDependencies 禁止依赖 ${legacy}`);
  }

  // 2. UI 中立能力包与工程基础包（允许在同主版本内向上演进）
  const expectedAppDeps = [
    ['@keel-ui/app-runtime', 3, [3, 2, 0]],
    ['@keel-ui/hooks', 3, [3, 3, 0]],
    ['@keel-ui/tokens', 3, [3, 3, 0]],
    ['@keel-ui/utils', 3, [3, 0, 0]],
  ];
  for (const [name, major, minTuple] of expectedAppDeps) {
    assert.ok(deps[name], `packages/package.json 缺少依赖 ${name}`);
    assertSameMajorAtLeast(deps[name], major, minTuple, `${name} 版本范围不满足兼容基线`);
  }

  for (const name of ['@keel-ui/tsconfig', '@keel-ui/vite-config']) {
    assert.ok(devDeps[name], `packages/package.json 缺少工程基础包 ${name}`);
    assertSameMajorAtLeast(devDeps[name], 4, [4, 0, 0], `${name} 在 v4 应为 4.x`);
  }

  assert.ok(rootDevDeps['@keel-ui/eslint-config'], '根 package.json 缺少工程基础包 @keel-ui/eslint-config');
  assertSameMajorAtLeast(rootDevDeps['@keel-ui/eslint-config'], 4, [4, 0, 0], '@keel-ui/eslint-config 在 v4 应为 4.x');

  assert.ok(rootDevDeps['@keel-ui/orval-config'], '根 package.json 缺少工程基础包 @keel-ui/orval-config');
  assertSameMajorAtLeast(rootDevDeps['@keel-ui/orval-config'], 3, [3, 0, 0], '@keel-ui/orval-config 应满足 3.x 基线');

  assert.ok(rootDevDeps['@keel-ui/mcp'], '根 package.json 缺少 @keel-ui/mcp，无法离线执行 pnpm exec keel-mcp');
  assertSameMajorAtLeast(rootDevDeps['@keel-ui/mcp'], 4, [4, 0, 0], '@keel-ui/mcp 在 v4 应为 4.x');
}

test('Keel UI v4 轻量化工程底座契约：构建插件与微应用运行时统一收敛至 @keel-ui/* 工程包', async () => {
  assert.equal(existsSync(resolve(repoRoot, 'packages/vite-plugins')), false, '公共构建插件已收敛至 @keel-ui/vite-config');
  assert.equal(existsSync(resolve(repoRoot, 'packages/src/runtime')), false, '微应用生命周期已收敛至 @keel-ui/app-runtime');
  assert.equal(existsSync(resolve(repoRoot, 'packages/src/polyfills')), false, 'Chrome 90 Polyfill 已收敛至 @keel-ui/app-runtime');

  const viteConfig = await readFile(resolve(repoRoot, 'packages/vite.config.ts'), 'utf8');
  assert.match(viteConfig, /@keel-ui\/vite-config/, 'packages/vite.config.ts 应使用 @keel-ui/vite-config');
  assert.doesNotMatch(viteConfig, /createKeelUiPlugin|keelComponentsIsolation|keelRootEntry|keelDevOptimizer/);
  assert.doesNotMatch(viteConfig, /@keel-ui\/components\/vite/);
  assert.doesNotMatch(viteConfig, /@formily\/(core|vue|antdv)/);
  assert.doesNotMatch(viteConfig, /ant-design-vue/);
});

test('Keel UI v4 逐包依赖兼容矩阵：校验 v4 UI 与工程层组合、兼容次版本演进并拦截混装反例', async () => {
  const rootPkg = JSON.parse(await readFile(resolve(repoRoot, 'package.json'), 'utf8'));
  const appPkg = JSON.parse(await readFile(resolve(repoRoot, 'packages/package.json'), 'utf8'));
  assertV4DependencyMatrix(rootPkg, appPkg);

  // 正例：antdv-next 升级至 1.10.0+ 等同主版本演进必须平滑通过
  assert.doesNotThrow(() =>
    assertV4DependencyMatrix(rootPkg, {
      ...appPkg,
      dependencies: { ...appPkg.dependencies, 'antdv-next': '^1.10.2', '@antdv-next/icons': '^1.2.0' },
    })
  );

  // 反例 1：回退到旧 v3 @keel-ui/components 必须失败
  assert.throws(
    () =>
      assertV4DependencyMatrix(rootPkg, {
        ...appPkg,
        dependencies: { ...appPkg.dependencies, '@keel-ui/components': '^3.6.1' },
      }),
    /@keel-ui\/components/
  );

  // 反例 2：混装旧底座 ant-design-vue 或 @ant-design/icons-vue 必须失败
  assert.throws(
    () =>
      assertV4DependencyMatrix(rootPkg, {
        ...appPkg,
        dependencies: { ...appPkg.dependencies, 'ant-design-vue': '^4.2.6' },
      }),
    /ant-design-vue/
  );
  assert.throws(
    () =>
      assertV4DependencyMatrix(rootPkg, {
        ...appPkg,
        dependencies: { ...appPkg.dependencies, '@ant-design/icons-vue': '^7.0.1' },
      }),
    /@ant-design\/icons-vue/
  );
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
    const run = (...args) =>
      execFileSync(process.execPath, [script, '--skip-skills', ...args], {
        cwd: template,
        stdio: 'pipe',
        timeout: 10000,
        env: { ...process.env, PATH: root },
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
    await writeFile(
      resolve(root, 'npm'),
      `#!/bin/sh
echo '["3.0.0","3.1.8","3.2.5","4.0.0","4.1.2","5.0.0","3.3.0-beta.1","4.2.0-beta.1"]'
`,
      { mode: 0o755 }
    );
    await writeFile(resolve(root, 'pnpm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    run('--name', 'updated', '--target-dir', root, '--latest-deps');
    const workspace = await versions('updated', 'package.json');
    const app = await versions('updated', 'packages/package.json');
    assert.equal(workspace['@keel-ui/eslint-config'], '^4.1.2');
    assert.equal(workspace['@keel-ui/orval-config'], '^3.2.5');
    assert.equal(app['@keel-ui/app-runtime'], '^3.2.5');
    for (const name of ['vite-config', 'tsconfig', 'components']) assert.equal(app['@keel-ui/' + name], '^4.1.2');
    assert.equal(app['@keel-ui/hooks'], '^3.3.1');
    assert.equal(app['@keel-ui/tokens'], '^3.4.0');
  });
}
