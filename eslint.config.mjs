import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { importX } from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import vue from 'eslint-plugin-vue';
import globals from 'globals';
import ts from 'typescript-eslint';
import { defineConfig } from 'eslint/config';

/** 应用与构建脚本使用相同的 TS 解析器。Vue SFC 仍由 Vue 解析器处理模板。 */
export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/*.d.ts',
      '**/*.min.js',
      'packages/src/api/generated/**',
      'packages/src/api/index.ts',
      'packages/src/api/mutator.ts',
    ],
  },
  js.configs.recommended,
  ts.configs.recommended,
  vue.configs['flat/recommended'],
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx,jsx,mts,cts,vue}'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
      parserOptions: { parser: ts.parser, extraFileExtensions: ['.vue'] },
    },
    plugins: { 'import-x': importX },
    settings: {
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          project: './packages/tsconfig.json',
          extensions: ['.ts', '.tsx', '.d.ts', '.js', '.mjs', '.cjs', '.json', '.vue'],
        }),
      ],
      'import-x/extensions': ['.js', '.jsx', '.ts', '.tsx', '.vue'],
      'import-x/parsers': { '@typescript-eslint/parser': ['.ts', '.tsx'], 'vue-eslint-parser': ['.vue'] },
    },
    rules: {
      ...importX.flatConfigs.recommended.rules,
      ...importX.flatConfigs.typescript.rules,
      'import-x/default': 'off',
      'import-x/namespace': 'off',
      'import-x/no-named-as-default': 'warn',
      'import-x/no-unresolved': 'error',
      'import-x/no-absolute-path': 'error',
      'import-x/no-self-import': 'error',
      'import-x/no-useless-path-segments': 'error',
      'import-x/no-cycle': process.env.ESLINT_CYCLE_CHECK === 'true' ? ['error', { ignoreExternal: true }] : 'off',
      'no-unused-vars': 'off',
      'no-undef': 'warn',
      'no-console': process.env.NODE_ENV === 'production' ? 'error' : 'warn',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'prefer-const': 'error',
      eqeqeq: ['error', 'always'],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-unused-expressions': 'error',
      '@typescript-eslint/no-empty-function': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'warn',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      'vue/multi-word-component-names': 'off',
      'vue/no-unused-components': 'error',
      'vue/no-unused-vars': 'error',
      'vue/require-v-for-key': 'error',
      'vue/require-prop-types': 'error',
      'vue/valid-v-slot': 'error',
    },
  },
  {
    files: ['packages/src/**/*.{js,jsx,ts,tsx,mjs,cjs,cts,mts,vue}'],
    rules: {
      'vue/no-restricted-html-elements': [
        'error',
        { element: ['a-table', 'ATable'], message: '业务列表请使用 KTable。' },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'ant-design-vue', importNames: ['Table'], message: '业务列表请使用 KTable。' }],
          patterns: [{ group: ['@formily/*', '@formily/**'], message: '业务表单请使用 KFormily 和 JSON Schema。' }],
        },
      ],
      'no-restricted-globals': [
        'error',
        { globals: [{ name: 'fetch', message: '业务请求请使用 Orval 和 mutator。' }], checkGlobalObject: true },
      ],
    },
  },
  {
    // 保留启动、跨页语言及接口异常的诊断，不允许业务页面使用 console 调试输出。
    files: [
      'packages/src/main.ts',
      'packages/src/locales/bridge.ts',
      'packages/src/components/LocaleSelect/index.vue',
      'packages/src/utils/errorHandler.ts',
    ],
    rules: { 'no-console': ['error', { allow: ['warn', 'error'] }] },
  },
  {
    files: ['scripts/**', '**/__tests__/**', '**/*.{test,spec}.*', '**/*.dev.*', '**/*.development.*'],
    rules: { 'no-console': 'off' },
  },
  prettier
);
