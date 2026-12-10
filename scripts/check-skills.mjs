import assert from 'node:assert/strict';
import { readFile, realpath, access } from 'node:fs/promises';
import { resolve } from 'node:path';

/** 校验同步来源、关键业务技能及受版本控制的 IDE 投影，阻止旧源静默删减技能。 */
const root = resolve(process.argv[2] ?? '.');
const primary = resolve(root, '.agents/skills');
const manifest = JSON.parse(await readFile(resolve(primary, '.keel-skills-manifest.json'), 'utf8'));
assert.equal(manifest.source, '@keel-ui/skills', 'Skills 来源不是当前官方发布包，请升级 @keel-ui/skills-cli');
const skills = new Set(manifest.skills);
for (const name of [
  'api-integration',
  'file-export-download',
  'frontend-commit',
  'i18n-locale-management',
  'keel-create-microapp',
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
]) {
  assert.ok(skills.has(name), `同步清单缺少业务技能 ${name}`);
}
for (const name of [
  'release-workflow',
  'component-development',
  'skill-development',
  'sync-internal-dev',
  'use-polling-task',
  'component-selection-imports',
]) {
  assert.ok(!skills.has(name), `模板不应包含组件库维护或已收敛下线技能 ${name}`);
}
const cursorrules = await readFile(resolve(root, '.cursorrules'), 'utf8');
const skillsBlockMatch = cursorrules.match(/# --- Keel AI SKILLS START ---([\s\S]*?)# --- Keel AI SKILLS END ---/);
assert.ok(skillsBlockMatch, '.cursorrules 缺少 Keel AI SKILLS 块');
const skillsBlock = skillsBlockMatch[1];

for (const name of skills) {
  await access(resolve(primary, name, 'SKILL.md'));
  assert.ok(skillsBlock.includes(`.agents/skills/${name}/SKILL.md`), `.cursorrules 规则索引遗漏 ${name}`);
  for (const directory of ['.agent/skills', '.claude/skills']) {
    const symlinkPath = resolve(root, directory, name);
    try {
      await access(symlinkPath);
      assert.equal(
        await realpath(symlinkPath),
        await realpath(resolve(primary, name)),
        `${directory}/${name} 没有指向主目录`
      );
    } catch (error) {
      // 在 CI 或未建立 IDE 软链接的环境中跳过可选投影检查
      if (error?.code === 'ENOENT') {
        continue;
      }
      throw error;
    }
  }
}
console.log(`Skills 来源、${skills.size} 个业务技能、规则索引与 IDE 链接校验通过。`);
