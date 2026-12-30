#!/usr/bin/env node
/**
 * 批量调用本地 @keel-ui/mcp 离线审计微应用业务源码。
 * - 默认递归扫描 packages/src（跳过自动生成目录 api/generated、测试目录与基础 Token 样式定义文件）；
 * - 支持显式传入单个或多个源码文件路径（如 pnpm audit:keel packages/src/views/Home/index.vue）。
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const SOURCE_FILE = /\.(?:vue|[cm]?[jt]s|[jt]sx|less|css|scss)$/i;
const SKIP_RELATIVE_FILES = new Set(['packages/src/styles/theme-root.less', 'packages/src/styles/index.less']);
const BATCH_SIZE = 40;

/** 递归收集业务源码文件（显式跳过符号链接、自动生成 API 与测试目录）。 */
function collectSourceFiles(dir, result = []) {
  if (!fs.existsSync(dir)) return result;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const absPath = path.join(dir, entry.name);
    const relPath = path.relative(projectRoot, absPath).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (relPath === 'packages/src/api/generated' || entry.name === '__tests__' || entry.name === 'node_modules') {
        continue;
      }
      collectSourceFiles(absPath, result);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!SOURCE_FILE.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
    if (SKIP_RELATIVE_FILES.has(relPath)) continue;
    result.push(relPath);
  }
  return result;
}

const rawArgs = process.argv.slice(2);
const flags = [];
const explicitTargets = [];
for (const arg of rawArgs) {
  if (arg === '--json' || arg === '--strict') {
    if (!flags.includes(arg)) flags.push(arg);
  } else if (arg === '--standard') {
    flags.push('--standard');
  } else if (!arg.startsWith('-')) {
    explicitTargets.push(arg);
  }
}

const useStandard = flags.includes('--standard');
const auditFlags = flags.filter(flag => flag !== '--standard');
if (!useStandard && !auditFlags.includes('--strict')) {
  auditFlags.unshift('--strict');
}

const files = explicitTargets.length > 0 ? explicitTargets : collectSourceFiles(path.join(projectRoot, 'packages/src'));
if (files.length === 0) {
  console.log('未发现可审计的业务源码文件。');
  process.exit(0);
}

const isWin = process.platform === 'win32';
const localBin = path.join(projectRoot, 'node_modules/.bin', isWin ? 'keel-mcp.cmd' : 'keel-mcp');
const hasLocalBin = fs.existsSync(localBin);

let failed = false;
for (let i = 0; i < files.length; i += BATCH_SIZE) {
  const chunk = files.slice(i, i + BATCH_SIZE);
  const command = hasLocalBin ? localBin : isWin ? 'pnpm.cmd' : 'pnpm';
  const args = hasLocalBin
    ? ['audit', ...auditFlags, '--', ...chunk]
    : ['exec', 'keel-mcp', 'audit', ...auditFlags, '--', ...chunk];
  const res = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: isWin && !hasLocalBin,
  });
  if (res.error) {
    console.error(`[audit:keel] 启动 keel-mcp 失败: ${res.error.message}`);
    process.exit(1);
  }
  if (res.status !== 0) {
    failed = true;
  }
}

process.exit(failed ? 1 : 0);
