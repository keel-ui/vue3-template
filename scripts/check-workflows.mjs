#!/usr/bin/env node

/**
 * GitHub Actions 工作流安全自检门禁：
 * 1. 所有外部 Action 必须锁定 40 位 Commit SHA 并附带 `# vX.Y.Z` 版本注释；
 * 2. 每个 workflow 顶层必须显式声明 `permissions: {}`；
 * 3. 每个 job 必须配置 `timeout-minutes`；
 * 4. 禁止在 `run:` 块内直接插值 `${{ github.event.* }}` 或 `${{ inputs.* }}`；
 * 5. 所有引用的本地脚本必须存在。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHA_PINNED_USES_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+/;
const UNSAFE_RUN_EXPR_REGEX = /\$\{\{\s*(?:github\.event\.|inputs\.)/;

/**
 * 校验单个 workflow YAML 文件。
 *
 * @param {string} relPath 相对仓库根路径
 * @param {string} content YAML 文本
 * @param {string} [rootDir] 仓库根目录
 * @returns {string[]} 错误消息列表
 */
export function validateWorkflowContent(relPath, content, rootDir = ROOT_DIR) {
  const errors = [];
  const lines = content.split(/\r?\n/);

  if (!/^permissions:\s*\{\s*\}\s*$/m.test(content)) {
    errors.push(`${relPath}: 顶层必须显式声明 "permissions: {}"，再按 Job 分配最小权限`);
  }

  lines.forEach((line, index) => {
    const lineNo = index + 1;
    const usesMatch = /^\s*(?:-\s*)?uses:\s*(.+?)\s*$/.exec(line);
    if (usesMatch) {
      const target = usesMatch[1].replace(/^['"]|['"]$/g, '');
      if (!target.startsWith('./') && !SHA_PINNED_USES_REGEX.test(target)) {
        errors.push(`${relPath}:${lineNo}: 外部 Action 必须锁定 40 位 Commit SHA 并附带 "# vX.Y.Z" 注释，当前为 "${target}"`);
      }
    }

    const scriptMatches = line.matchAll(/\bnode\s+(scripts\/[A-Za-z0-9_./-]+\.m?js)\b/g);
    for (const match of scriptMatches) {
      const scriptRel = match[1];
      if (!fs.existsSync(path.join(rootDir, scriptRel))) {
        errors.push(`${relPath}:${lineNo}: 引用的本地脚本不存在: ${scriptRel}`);
      }
    }
  });

  let inJobs = false;
  let currentJob = null;
  let currentJobHasTimeout = false;
  const flushJob = () => {
    if (currentJob && !currentJobHasTimeout) {
      errors.push(`${relPath}: Job "${currentJob}" 缺少 timeout-minutes 防挂起配置`);
    }
  };
  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      continue;
    }
    if (inJobs && /^[A-Za-z0-9_-]+:/.test(line)) {
      flushJob();
      inJobs = false;
      currentJob = null;
      continue;
    }
    if (!inJobs) continue;
    const jobMatch = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jobMatch) {
      flushJob();
      currentJob = jobMatch[1];
      currentJobHasTimeout = false;
      continue;
    }
    if (currentJob && /^ {4}timeout-minutes:\s*\d+\s*$/.test(line)) {
      currentJobHasTimeout = true;
    }
  }
  flushJob();

  let inRunBlock = false;
  let runIndent = 0;
  lines.forEach((line, index) => {
    const lineNo = index + 1;
    const singleRunMatch = /^(\s*)(?:-\s*)?run:\s*(.+)$/.exec(line);
    if (singleRunMatch) {
      const rest = singleRunMatch[2].trim();
      if (rest === '|' || rest === '|-' || rest === '>' || rest === '>-') {
        inRunBlock = true;
        runIndent = singleRunMatch[1].length + (line.trimStart().startsWith('- ') ? 2 : 0);
      } else {
        inRunBlock = false;
        if (UNSAFE_RUN_EXPR_REGEX.test(rest)) {
          errors.push(`${relPath}:${lineNo}: run 行内禁止直接插值 github.event.* 或 inputs.*，请改用 env 传递`);
        }
      }
      return;
    }
    if (inRunBlock) {
      if (line.trim() === '') return;
      const currentIndent = line.length - line.trimStart().length;
      if (currentIndent <= runIndent) {
        inRunBlock = false;
        return;
      }
      if (UNSAFE_RUN_EXPR_REGEX.test(line)) {
        errors.push(`${relPath}:${lineNo}: run 多行脚本禁止直接插值 github.event.* 或 inputs.*，请改用 env 传递`);
      }
    }
  });

  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const workflowsDir = path.join(ROOT_DIR, '.github/workflows');
  const files = fs.existsSync(workflowsDir)
    ? fs
        .readdirSync(workflowsDir)
        .filter(name => name.endsWith('.yml') || name.endsWith('.yaml'))
        .sort()
        .map(name => `.github/workflows/${name}`)
    : [];

  if (files.length === 0) {
    console.error('[check-workflows] ❌ 未发现任何 workflow 文件');
    process.exit(1);
  }

  const errors = [];
  for (const relPath of files) {
    const content = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
    errors.push(...validateWorkflowContent(relPath, content, ROOT_DIR));
  }

  if (errors.length > 0) {
    console.error(`[check-workflows] ❌ 发现 ${errors.length} 项工作流安全问题：`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(`[check-workflows] ✅ 已校验 ${files.length} 个工作流文件（SHA 锁定、最小权限、超时与防注入全部通过）`);
}
