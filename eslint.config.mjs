import { defineKeelEslintConfig } from '@keel-ui/eslint-config';

/** 继承 Keel 公共微应用 ESLint 10 Flat 规范；项目差异化规则可直接追加为后续参数。 */
export default defineKeelEslintConfig(
  {},
  {
    files: ['packages/src/**/*.vue'],
    rules: { 'vue/block-order': ['error', { order: ['script', 'template', 'style'] }] },
  },
  {
    files: ['packages/src/views/**/index.vue'],
    rules: { 'max-lines': ['error', 150] },
  }
);
