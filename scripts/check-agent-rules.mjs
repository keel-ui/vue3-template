#!/usr/bin/env node
/**
 * Agent 规则、上下文分层与健康度门禁检查脚本
 * 1. 验证 AGENTS.md 行数 ≤ 100 行（防膨胀）
 * 2. 验证 CLAUDE.md 软链接或 Windows 等价镜像文件有效性
 * 3. 验证 specs/ 与 docs/ 分层规范
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const MAX_AGENTS_LINES = 100;

function checkAgentsMd() {
  const agentsPath = path.join(repoRoot, 'AGENTS.md');
  if (!fs.existsSync(agentsPath)) {
    console.error('❌ [Error] 根目录下未找到 AGENTS.md！');
    process.exit(1);
  }

  const content = fs.readFileSync(agentsPath, 'utf8');
  const lines = content.split('\n').length;

  if (lines > MAX_AGENTS_LINES) {
    console.error(`❌ [Error] AGENTS.md 超过行数上限 (${lines} 行 > ${MAX_AGENTS_LINES} 行)！`);
    console.error('   请遵循上下文分层原则，将架构解释迁移至 docs/，操作步骤迁移至 .agents/skills/，任务细节迁移至 specs/。');
    process.exit(1);
  }

  console.log(`✅ [Pass] AGENTS.md 保持精炼 (${lines}/${MAX_AGENTS_LINES} 行)`);
}

function checkClaudeMapping() {
  const agentsPath = path.join(repoRoot, 'AGENTS.md');
  const claudePath = path.join(repoRoot, 'CLAUDE.md');
  const agentsContent = fs.readFileSync(agentsPath, 'utf8');

  let lstat = null;
  try {
    lstat = fs.lstatSync(claudePath);
  } catch {
    // 路径不存在时保持 null
  }

  // 兼容：1) 有效软链接指向 AGENTS.md；2) Windows 无软链权限时与 AGENTS.md 字节一致的镜像文件
  if (lstat?.isSymbolicLink()) {
    try {
      if (fs.realpathSync(claudePath) === fs.realpathSync(agentsPath)) {
        console.log('✅ [Pass] CLAUDE.md 兼容软链接映射正常');
        return;
      }
    } catch {
      // 悬空软链接，走下方修复
    }
  } else if (lstat?.isFile()) {
    const claudeContent = fs.readFileSync(claudePath, 'utf8');
    if (claudeContent === agentsContent) {
      console.log('✅ [Pass] CLAUDE.md 与 AGENTS.md 内容同步正常');
      return;
    }
  }

  console.warn('⚠️ [Warn] CLAUDE.md 缺失、软链接退化或与 AGENTS.md 不同步，正在自动修复...');
  try {
    fs.rmSync(claudePath, { force: true });
    fs.symlinkSync('AGENTS.md', claudePath);
    console.log('✅ [Pass] 已自动创建 CLAUDE.md -> AGENTS.md 软链接');
  } catch {
    fs.writeFileSync(claudePath, agentsContent, 'utf8');
    console.log('✅ [Pass] 已以字节镜像方式同步 CLAUDE.md（兼容无软链权限环境）');
  }
}

function checkContextLayers() {
  const requiredPaths = ['docs/architecture', 'docs/decisions', 'specs/TEMPLATE.md', 'specs/archive'];

  for (const relPath of requiredPaths) {
    const fullPath = path.join(repoRoot, relPath);
    if (!fs.existsSync(fullPath)) {
      console.error(`❌ [Error] 缺失上下文分层目录/文件: ${relPath}`);
      process.exit(1);
    }
  }

  const specsDir = path.join(repoRoot, 'specs');
  const specEntries = fs.readdirSync(specsDir).filter(name => {
    return name !== 'TEMPLATE.md' && name !== 'archive' && !name.startsWith('.');
  });

  if (specEntries.length > 0) {
    console.log(
      `ℹ️ [Info] 当前存在 ${specEntries.length} 份进行中的任务 Spec: ${specEntries.join(', ')}（任务完成后请移入 specs/archive/）`
    );
  }

  console.log('✅ [Pass] 上下文分层架构（docs / specs / skills / AGENTS.md）完整就绪');
}

function main() {
  console.log('🚀 开始 Agent 上下文分层与规则健康检查...');
  checkAgentsMd();
  checkClaudeMapping();
  checkContextLayers();
  console.log('🎉 所有 Agent 规则健康检查全部通过！');
}

main();
