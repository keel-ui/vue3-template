---
name: theme-token-usage
description: 指导 Vue3 Keel UI 微应用业务页面、公共组件、原型还原和主题修复使用可动态换肤的 CSS/Ant Design Token 与 KConfigProvider 局部主题配置，覆盖主色、hover/active/selected/focus、状态色、中性色、圆角与紧凑密度、透明色派生和暗色模式；当新增或修改 .vue、style.less、内联样式、TS 渲染配置、SVG 色值、配置主题换肤，或审查硬编码 #hex/rgb/渐变时使用。
---

# Keel UI 主题 Token 使用 Skill

## 触发条件

- 新增、重构或按原型实现 Vue3 业务页面、公共组件、布局、卡片、树、表格、表单、抽屉和详情页。
- 修改 `.vue`、`.less`、`.css`、`.scss`、TS/TSX 渲染配置或 SVG 中的颜色、背景、边框、阴影、渐变。
- 页面需要跟随主应用主题、预设主题、暗色模式、紧凑密度或运行时主色/圆角/表面色切换。
- 在微应用根节点或局部业务面板通过 `KConfigProvider`、`applyKeelTheme` 或 `createAntdFullThemeToken` 配置动态主题。
- 评审或修复 `#1677ff`、`#3371ff`、`rgb/rgba/hsl` 等硬编码色值。

## 不适用场景

- 只维护主题源文件中的默认值或主题预设，例如 `variables.less`、`store/theme.ts`、`config/themes.ts`。
- 用户明确要求不可换肤的品牌插画、数据可视化固定色板或第三方资产原色；仍需在代码中注明固定色语义。
- 只修改与视觉无关的类型、接口或纯业务逻辑。

## 开发前检查

1. 读取当前微应用的 `packages/src/styles/variables.less`、主题 store/config 和相近页面，确认真实 Token 名称与运行时同步逻辑。
2. 确认主应用传入的 `colorPrimary` 最终是否同步到 Ant Design ConfigProvider、Keel CSS 变量和 VXE 变量。
3. 搜索本次改动涉及的硬编码色值，覆盖 SFC style、`style.less`、内联 `style`、`:style`、TS 配置、SVG `fill/stroke`。
4. 区分“主题消费代码”和“主题定义代码”；禁止机械替换主题源文件中的合法默认色板。

> 变量在 `:root` 中声明，不代表它会随运行时主题更新。必须同时检查主题同步代码是否写入该变量。

## Token 选择与主题配置入口

应用入口引入 `@keel-ui/tokens/tokens.css`。在 [生成的 Token 图谱](../keel-ui-business-page-generation/references/tokens-map.md) 或 MCP `query_design_tokens` 中按语义查值。色差反查可辅助设计对齐，状态与颜色用途仍由设计语义决定。需要可视化调试配色、圆角、控件高度、紧凑密度、WCAG 2.1 对比度并一键导出配置代码时，可参考文档站在线工作台 `/guide/theme-studio`（Theme Studio）。

- **声明式局部隔离换肤（推荐）**：使用 `<KConfigProvider :theme="theme" :dark="isDark">`，支持 `primary`、`success`、`warning`、`error`、`radius`、`controlHeight`、`fontSize`、`compact` 与 `surfaceOverrides`（9 项语义表面/文字/边框变量）；内部通过 `[data-keel-scope]` 局部注入 `--keel-*` 与 `--primary-color-rgb`，同步 `data-vxe-ui-theme` 驱动局部 `KTable` 暗色，并经 `createAntdFullThemeToken` 桥接 AntDV 4 完整 Token 与 `compactAlgorithm`，不污染全局 `:root`。
- **命令式全局/门户换肤**：使用 `@keel-ui/tokens` 的 `applyKeelTheme(options)` 或纯函数 `resolveKeelTokenVars(options)`，在 `mirrorToLegacy !== false` 时已自动同步写入 Chrome 90 兼容通道 `--primary-color-rgb`（逗号分隔 RGB），无需业务手写 RGB 拆分逻辑。
- **语义状态按钮**：`<KButton type="primary" theme="success | warning | danger">` 已原生消费 `--keel-color-{success,warning,error}-{6,5,7}`，业务无需手写 CSS 覆写状态按钮颜色。

Chrome 90 默认使用主题层随换肤同步的 `--primary-color-rgb` 三通道值。仅在已确认支持的目标或有回退的 `@supports` 内使用 `color-mix()`。

```less
background: rgba(var(--primary-color-rgb), 0.1);
box-shadow: 0 0 0 3px rgba(var(--primary-color-rgb), 0.15);
```

## 硬约束（禁止/必须）

- 必须优先让 `KButton`、`KTable`、`KTree`、`KFormily` 和同代基础组件（v4 `antdv-next` / v3 `ant-design-vue`）消费 ConfigProvider 主题；非必要不覆盖其主色样式。
- 业务消费代码禁止直接写品牌蓝、主题红及其 hover/active/selected/focus 色阶，包括十六进制、`rgb/rgba/hsl`、渐变和阴影。
- 必须使用语义 Token；禁止仅按“颜色长得接近”替换，例如把错误态改成主色。
- `var()` fallback 必须与项目默认 Token 一致；fallback 只负责兼容，不得成为实际换肤来源。
- 禁止在页面局部随意发明 `--primary-light` 等新变量。确需新增时，必须在统一主题源声明，并在运行时主题同步链路中更新。
- 禁止对 CSS 变量使用 Less 编译期颜色函数，例如 `fade(@primary-color, 10%)`；`@primary-color` 指向 `var()` 时无法可靠计算。
- 禁止写 `rgba(var(--keel-color-primary-6), 0.1)`；十六进制 CSS 变量不能直接作为 `rgba()` 通道参数。
- 固定数据可视化色板、品牌资产原色或遮罩色允许保留，但必须与换肤语义无关，并添加中文说明。
- 新增交互样式时必须覆盖 default、hover、active、selected、focus、disabled 中实际存在的状态。

## 标准代码骨架

### 1. 声明式局部隔离主题（`KConfigProvider`）

```vue
<script setup lang="ts">
import { KConfigProvider, zhCN } from '@keel-ui/components/locale';
import type { KeelThemeOptions } from '@keel-ui/tokens';

const themeOptions: KeelThemeOptions = {
  primary: '#2563eb',
  radius: 8,
  controlHeight: 32,
  fontSize: 14,
  compact: false,
  surfaceOverrides: {
    '--keel-bg-container': '#ffffff',
  },
};
</script>

<template>
  <KConfigProvider :locale="zhCN" :theme="themeOptions" :dark="false">
    <router-view />
  </KConfigProvider>
</template>
```

### 2. 业务模块样式消费 Token

```less
.module-card {
  color: var(--keel-text-primary);
  background: var(--keel-bg-container);
  border: 1px solid var(--keel-border-secondary);

  &__link {
    color: var(--keel-color-primary-6);

    &:hover {
      color: var(--keel-color-primary-5);
    }
  }

  &.is-selected {
    color: var(--keel-color-primary-6);
    background: rgba(var(--primary-color-rgb), 0.1);
    border-color: var(--keel-color-primary-6);
  }

  &:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px rgba(var(--primary-color-rgb), 0.15);
  }
}
```

仅在 JS、图表或 Canvas 必须读取计算后色值时，优先使用当前已安装基础组件库（v4 `antdv-next` 或 v3 `ant-design-vue`）的 `theme.useToken()`；若消费微应用 CSS 变量，则通过 `getComputedStyle(document.documentElement)` 读取，不复制默认色板到业务常量。

## 验证流程

1. 扫描本次变更中的 `#hex`、`rgb/rgba`、`hsl/hsla`、渐变和 SVG 色值，逐项说明保留理由或替换为 Token。
2. 至少使用默认主色和一个明显不同的主色（例如红色）验证页面。
3. 检查文字、链接、图标、边框、背景、阴影以及 hover/active/selected/focus 状态是否同步变化。
4. 项目支持暗色模式时，再验证正文、次要文字、容器背景和边框；不得只验证主色。
5. 有原型截图时，主题适配与视觉还原必须同时通过，不能为像素接近而写死色值。

## 交付检查清单

- [ ] 已检查项目真实主题入口、Token 声明与运行时同步链路。
- [ ] 业务页面未硬编码品牌色及其交互态色阶。
- [ ] 主色透明态来自可动态更新的 Token，不依赖未同步的 `--primary-1` fallback。
- [ ] 状态色、中性色、容器背景和边框使用正确语义 Token。
- [ ] 已检查 SFC、Less、内联样式、TS 配置和 SVG，不只检查 `style.less`。
- [ ] 已用至少两种差异明显的主题色验证实际效果。
- [ ] 项目支持暗色模式时已完成暗色验收。
- [ ] 保留的固定色值均有明确、合理的非换肤语义。

## 失败兜底策略

- 找不到 Token 时，先查项目 `variables.less`、主题 store/config 和 `llms-full.txt`；禁止猜测变量名。
- 只有颜色值但没有语义 Token 时，先在统一主题源补充语义变量和运行时同步，再在页面消费。
- 第三方组件不跟随主题时，优先通过 ConfigProvider/component token 或其官方 CSS 变量桥接；最后才使用受控的深度样式覆盖。
- 浏览器目标不支持 `color-mix()` 时，在主题层生成并同步明确的透明态变量；不要在各页面散落固定透明色。
