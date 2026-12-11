---
name: keel-heavy-extensions
description: 安装与延迟加载 Monaco 编辑器、ECharts 图表、Univer 电子表格以及 Office/PDF/PPTX 预览，处理重型扩展独立包、worker、导入样式、首屏体积与按需渲染，适用于内容预览与编辑工具的接入和部署。
---

# Keel 重型扩展

## 触发条件

在 Monaco 编辑器、ECharts 图表、Univer 电子表格、Office 或 PDF/PPTX 预览功能涉及安装、部署、懒加载时使用。

## 不适用场景

一般业务数据表格使用 [列表模块](../page-list-module/SKILL.md)。

## 硬约束（禁止/必须）

1. 用 `resolve_keel_imports` 解析目标符号、样式和缺失依赖，查 `get_consumption_contract` 核对目标版本的 peer。四个领域包分别是 `@keel-ui/monaco`、`@keel-ui/echarts`、`@keel-ui/sheet` 与 `@keel-ui/office-preview`。详见 [生成的组件地图](../keel-ui-business-page-generation/references/component-map.md)。
2. 把组件、其样式与运行时扩展放进同一异步路由或异步组件入口。首屏 main/App/layout/store 不挂载重型包，每个业务页面只加载使用的扩展。已有构建拆包规则先查产物，避免把这些能力重新合到首屏。
3. 用 `get_demo` 检查 Monaco worker/WASM、Univer 插件与多语言、Office/PDF worker 的真实部署路径。ECharts 渲染容器应有稳定尺寸，异步打开后验证 resize 和销毁。
4. Office 的 PPTX 属于 opt-in。仅在需要时安装 `@aiden0z/pptx-renderer@~1.4.0`，从 `@keel-ui/office-preview/pptx` 取得 `registerPptxRenderer`，在异步预览入口首次渲染前注册。旧扩展接口或版本先查消费契约。

## 标准代码骨架

```ts
import { defineAsyncComponent } from 'vue';

const KeelEditor = defineAsyncComponent(async () => {
  await import('@keel-ui/monaco/style.css');
  return (await import('@keel-ui/monaco')).KMonaco;
});
```

## 交付检查清单

- 对主入口与新增页面分别跑 `validate_keel_code`。在构建的依赖图或浏览器 Network 里确认重型 chunk 只在目标功能打开后下载。
- 验证加载失败提示、重复开关、销毁、主题及子路径部署。PPTX 只在开启该能力的环境验证。

## 失败兜底策略

- worker 或样式请求失败时核对目标包官方 Demo 与实际静态资源部署路径，再重新验证异步挂载。
