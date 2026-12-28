import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { ESLint } from 'eslint';

const eslint = new ESLint({ cwd: resolve(import.meta.dirname, '..') });

test('业务 TS 和 Vue 都拦截绕过组件与接口契约以及跨代混用旧库的写法', async () => {
  for (const [source, rule] of [
    ["import { Table as Grid } from 'antdv-next';", 'no-restricted-imports'],
    ["import { Button } from 'ant-design-vue';", 'no-restricted-imports'],
    ["import { UserOutlined } from '@ant-design/icons-vue';", 'no-restricted-imports'],
    ["import Form from '@formily/antdv';", 'no-restricted-imports'],
    ["fetch('/api');", 'no-restricted-globals'],
    ["globalThis.fetch('/api');", 'no-restricted-globals'],
  ]) {
    for (const ext of ['ts', 'vue']) {
      const code = ext === 'vue' ? '<script setup lang="ts">' + source + '</script>' : source;
      const [result] = await eslint.lintText(code, { filePath: 'packages/src/views/Orders/index.' + ext });
      assert.ok(result.messages.some(m => m.ruleId === rule && m.severity === 2), source + ' (' + ext + ')');
    }
  }
});

test('Vue 模板仅限制直接使用的 Ant 表格，保留 KTable', async () => {
  for (const tag of ['a-table', 'ATable', 'KTable']) {
    const [result] = await eslint.lintText('<template><' + tag + ' /></template>', {
      filePath: 'packages/src/views/Orders/index.vue',
    });
    assert.equal(result.messages.some(m => m.ruleId === 'vue/no-restricted-html-elements'), tag !== 'KTable', tag);
  }
});

test('业务入口强制脚本优先、150 行上限和主题颜色', async () => {
  const { fixedColors } = await import('./check-theme-colors.mjs');
  const [result] = await eslint.lintText('<template><div /></template>\n<script setup lang="ts">\n' + '\n'.repeat(150) + '</script>', {
    filePath: 'packages/src/views/Orders/index.vue',
  });
  for (const rule of ['vue/block-order', 'max-lines']) {
    assert.ok(result.messages.some(m => m.ruleId === rule && m.severity === 2), rule);
  }
  assert.equal(fixedColors('.x { background: linear-gradient(#fff, rgb(1,2,3)); }').length, 2);
  assert.deepEqual(fixedColors('#abc { color: rgba(var(--primary-color-rgb), 0.15); }'), []);
});
