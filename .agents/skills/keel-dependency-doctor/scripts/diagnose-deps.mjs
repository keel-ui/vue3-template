#!/usr/bin/env node

/**
 * 确定性前端 / 移动端微应用依赖体检与升级预演脚本（纯本地只读，零外部依赖、零网络请求）。
 *
 * 用法：
 *   node diagnose-deps.mjs [--pkg <path/to/package.json>] [--mode auto|pc|mobile] [--file <source>] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findRetiredEntry, inspectConsumptionImports, policy } from './consumption.bundle.mjs';

/** 移动端微应用严禁引入的 PC 端依赖清单。 */
const PC_ONLY_DEPS = [
  policy.defaultImport,
  ...policy.domainPackages.filter(name => !name.endsWith('/tokens')),
  'ant-design-vue',
  'vxe-table',
  'vxe-pc-ui',
];

/** 安装后需要留意首屏加载边界的第三方运行时。 */
const HEAVY_RUNTIME_DEPS = ['monaco-editor', 'echarts'];

function parseArgs(argv) {
  const opts = { pkgPath: path.resolve(process.cwd(), 'package.json'), mode: 'auto', json: false, files: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pkg' && argv[i + 1]) {
      opts.pkgPath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--mode' && argv[i + 1]) {
      opts.mode = argv[i + 1];
      i += 1;
    } else if (arg === '--file' && argv[i + 1]) {
      opts.files.push(path.resolve(argv[++i]));
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

/** 识别项目形态（移动端还是 PC 端）。 */
function detectProjectMode(pkg, requestedMode) {
  if (requestedMode === 'pc' || requestedMode === 'mobile') return requestedMode;
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  if (allDeps.vant || allDeps['@keel-ui/mobile-formily'] || allDeps['@capacitor/core']) {
    return 'mobile';
  }
  return 'pc';
}

/** 诊断给定 package.json 对象并返回结构化体检结果。 */
export function diagnosePackageManifest(pkg, requestedMode = 'auto', files = []) {
  const deps = pkg?.dependencies || {};
  const devDeps = pkg?.devDependencies || {};
  const allDeps = { ...pkg?.peerDependencies, ...pkg?.optionalDependencies, ...deps, ...devDeps };
  const mode = detectProjectMode(pkg || {}, requestedMode);
  const findings = [];

  // 1. 移动端跨端误引 PC 依赖检查
  if (mode === 'mobile') {
    for (const forbidden of PC_ONLY_DEPS) {
      if (allDeps[forbidden]) {
        findings.push({
          level: 'error',
          code: 'MOBILE_FORBIDDEN_PC_DEP',
          pkg: forbidden,
          version: allDeps[forbidden],
          message: `移动端项目禁止引入 PC 端依赖 "${forbidden}"，请移除并改用 Vant 4 或 @keel-ui/mobile-formily。`,
        });
      }
    }
  }

  for (const [name, version] of Object.entries(allDeps)) {
    const retired = findRetiredEntry(name);
    if (!retired) continue;
    const replacementRange = retired.replacement && policy.packageRanges[retired.replacement];
    const fix = replacementRange
      ? `pnpm remove ${name} && pnpm add ${retired.replacement}@${replacementRange}`
      : `pnpm remove ${name}`;
    findings.push({
      level: 'error',
      code: 'KEEL_RETIRED_DEPENDENCY',
      pkg: name,
      version,
      message: `v3 消费已退役 ${name}。${retired.replacement ? `替换为 ${retired.replacement}。` : ''}`,
      fix,
      migration: `${policy.migrationCommand} --dry-run`,
    });
  }
  for (const { filename, source } of files) {
    findings.push(
      ...inspectConsumptionImports(source, filename).map(finding => ({
        ...finding,
        file: filename,
      }))
    );
  }

  // 3. 重复声明检查（同时出现在 dependencies 和 devDependencies）
  for (const name of Object.keys(deps)) {
    if (Object.prototype.hasOwnProperty.call(devDeps, name)) {
      findings.push({
        level: 'warn',
        code: 'DUPLICATE_DEP_DECLARATION',
        pkg: name,
        version: `${deps[name]} vs ${devDeps[name]}`,
        message: `"${name}" 同时出现在 dependencies 与 devDependencies 中，建议去重。`,
      });
    }
  }

  // 4. 危险浮动版本检查（latest / * / 空范围）
  for (const [name, range] of Object.entries(allDeps)) {
    const normalized = String(range || '').trim();
    if (normalized === '*' || normalized === 'latest' || normalized === 'next' || normalized === '') {
      findings.push({
        level: 'error',
        code: 'UNPINNED_VERSION_RANGE',
        pkg: name,
        version: normalized || '(empty)',
        message: `"${name}" 使用了不可复现的浮动版本 "${normalized || '(empty)'}"，请锁定明确语义化版本范围。`,
      });
    }
  }

  // 5. @keel-ui/* 版本族盘点与 MCP 升级契约检查提醒
  const keelPackages = Object.entries(allDeps)
    .filter(([name]) => name.startsWith('@keel-ui/'))
    .map(([name, range]) => ({ name, range: String(range) }));

  const compEntry = keelPackages.find(p => p.name === '@keel-ui/components');
  if (compEntry) {
    const cleanVer = compEntry.range.replace(/^[\^~>=<\s]+/, '');
    const legacyCssPlugins = Object.keys(allDeps).filter(n => /postcss-prefix|style-isolation|qiankun-css/i.test(n));
    if (legacyCssPlugins.length > 0) {
      findings.push({
        level: 'warn',
        code: 'LEGACY_ISOLATION_PLUGIN_CONFLICT',
        pkg: legacyCssPlugins.join(', '),
        version: compEntry.range,
        message: `检测到旧样式隔离插件 (${legacyCssPlugins.join(', ')})，请在 v3 迁移时移除组件改写与旧隔离配置。`,
      });
    }
    findings.push({
      level: 'info',
      code: 'VERIFY_CONSUMPTION_CONTRACT',
      pkg: '@keel-ui/components',
      version: cleanVer,
      message: `建议调用 @keel-ui/mcp 的 get_consumption_contract({ componentsVersion: "${cleanVer}" }) 核对目标版本的领域包、入口和 peer。`,
    });
  }

  for (const { name, range } of keelPackages) {
    const expectedRange = policy.packageRanges[name];
    const major = /^[~^]?(\d+)\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.exec(range)?.[1];
    if (!expectedRange || !major || Number(major) === policy.compatibleMajor) continue;
    findings.push({
      level: 'warn',
      code: 'KEEL_VERSION_MISMATCH',
      pkg: name,
      version: range,
      message: `当前领域包规格与 v${policy.compatibleMajor} 的安装契约不一致。迁移前请核对目标版本及锁文件。`,
      fix: `pnpm add ${name}@${expectedRange}`,
      migration: `${policy.migrationCommand} --dry-run`,
    });
  }

  const foundHeavy = [...policy.heavyPackages, ...HEAVY_RUNTIME_DEPS].filter(name => allDeps[name]);
  if (foundHeavy.length) {
    findings.push({
      level: 'info',
      code: 'KEEL_HEAVY_LAZY_DEPS_PRESENT',
      pkg: foundHeavy.join(', '),
      version: '-',
      message: `检测到重型按需依赖（${foundHeavy.join(', ')}）；使用 --file 扫描入口文件的静态导入。`,
    });
  }

  if (allDeps['@keel-ui/eslint-config']) {
    const redundantEslint = [
      '@eslint/js',
      '@typescript-eslint/parser',
      'eslint-config-prettier',
      'eslint-import-resolver-typescript',
      'eslint-plugin-import-x',
      'eslint-plugin-vue',
      'typescript-eslint',
      'vue-eslint-parser',
    ].filter(name => allDeps[name]);
    if (redundantEslint.length > 0) {
      findings.push({
        level: 'warn',
        code: 'DUPLICATE_ESLINT_PLUGIN_WITH_CONFIG',
        pkg: redundantEslint.join(', '),
        version: allDeps['@keel-ui/eslint-config'],
        message: `已使用 @keel-ui/eslint-config，建议移除重复声明的底层 ESLint 插件（${redundantEslint.join(', ')}）避免版本漂移。`,
      });
    }
  }

  const errorCount = findings.filter(f => f.level === 'error').length;
  const warnCount = findings.filter(f => f.level === 'warn').length;

  return {
    projectName: pkg?.name || '(unnamed)',
    mode,
    verdict: errorCount > 0 ? 'ACTION_REQUIRED' : warnCount > 0 ? 'WARNINGS' : 'HEALTHY',
    summary: {
      dependencies: Object.keys(deps).length,
      devDependencies: Object.keys(devDeps).length,
      keelPackagesCount: keelPackages.length,
      errorCount,
      warnCount,
    },
    keelPackages,
    findings,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.pkgPath)) {
    console.error(`未找到 package.json: ${opts.pkgPath}`);
    process.exit(1);
  }
  const pkg = JSON.parse(fs.readFileSync(opts.pkgPath, 'utf8'));
  const files = opts.files.map(filename => ({ filename, source: fs.readFileSync(filename, 'utf8') }));
  const report = diagnosePackageManifest(pkg, opts.mode, files);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `Dependency Doctor [${report.projectName}] (${report.mode}): ${report.verdict} | 错误 ${report.summary.errorCount} / 警告 ${report.summary.warnCount}`
    );
    for (const item of report.findings) {
      console.log(`- [${item.level.toUpperCase()}][${item.code}] ${item.pkg}: ${item.message}`);
      if (item.fix) console.log(`  ${item.fix}`);
      if (item.migration) console.log(`  ${item.migration}`);
    }
  }
  if (report.summary.errorCount > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
