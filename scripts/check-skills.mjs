import assert from 'node:assert/strict';
import { readFile, realpath, access } from 'node:fs/promises';
import { resolve } from 'node:path';

/**
 * 校验同步来源、核心业务技能、.cursorrules 索引与可选 IDE 兼容投影。
 * 兼容微应用裁剪画像（microapp-v4 不强制包含 keel-create-microapp 与 keel-v3-migration）。
 */
const root = resolve(process.argv[2] ?? '.');
const primary = resolve(root, '.agents/skills');
const manifest = JSON.parse(await readFile(resolve(primary, '.keel-skills-manifest.json'), 'utf8'));
assert.equal(manifest.source, '@keel-ui/skills', 'Skills 来源不是当前官方发布包，请升级 @keel-ui/skills-cli');
const skills = new Set(manifest.skills);
assert.ok(skills.size > 0, '同步清单不能为空');

const CORE_BUSINESS_SKILLS = [
  'api-integration',
  'file-export-download',
  'frontend-commit',
  'i18n-locale-management',
  'keel-dependency-doctor',
  'keel-ripple-checker',
  'keel-scope-creep-detector',
  'keel-ui-business-page-generation',
  'ktree-usage',
  'page-form-module',
  'page-list-module',
  'prototype-page-acceptance',
  'theme-token-usage',
  'vue3-best-practices',
];

for (const name of CORE_BUSINESS_SKILLS) {
  assert.ok(skills.has(name), `同步清单缺少核心业务技能 ${name}`);
}
for (const name of [
  'release-workflow',
  'component-development',
  'skill-development',
  'sync-internal-dev',
  'use-polling-task',
  'component-selection-imports',
]) {
  assert.ok(!skills.has(name), `业务微应用不应包含组件库维护或已收敛下线技能 ${name}`);
}

const cursorrules = await readFile(resolve(root, '.cursorrules'), 'utf8');
const skillsBlockMatch = cursorrules.match(/# --- Keel AI SKILLS START ---([\s\S]*?)# --- Keel AI SKILLS END ---/);
assert.ok(skillsBlockMatch, '.cursorrules 缺少 Keel AI SKILLS 块');
const skillsBlock = skillsBlockMatch[1];

for (const name of skills) {
  await access(resolve(primary, name, 'SKILL.md'));
  assert.ok(skillsBlock.includes(`.agents/skills/${name}/SKILL.md`), `.cursorrules 规则索引遗漏 ${name}`);
  for (const directory of ['.agent/skills', '.claude/skills', '.cursor/skills', '.trae/skills']) {
    const symlinkPath = resolve(root, directory, name);
    try {
      await access(symlinkPath);
      assert.equal(
        await realpath(symlinkPath),
        await realpath(resolve(primary, name)),
        `${directory}/${name} 没有指向主目录`
      );
    } catch (error) {
      if (error?.code === 'ENOENT') {
        continue;
      }
      throw error;
    }
  }
}
console.log(`Skills 来源、${skills.size} 个业务技能、规则索引与 IDE 链接校验通过。`);
