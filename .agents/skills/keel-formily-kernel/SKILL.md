---
name: keel-formily-kernel
description: 扩展 Keel 自研表单内核与 Vue 绑定层，开发 connect、mapProps、mapReadPretty 自定义控件，调试 createForm、effects、ArrayField、SchemaField 和 x-reactions 作用域。
---

# Keel Formily 内核扩展

## 触发条件

自定义 Vue 控件接入、字段模型与数组变更、effects 生命周期、自定义校验器或内核级联动。

## 不适用场景

普通新增编辑查看、弹窗回填与提交刷新见 [表单模块](../page-form-module/SKILL.md)。

## 硬约束（禁止/必须）

1. 读 `keel://formily/kernel` 并通过 `get_component_schema` 核对符号。创建模型、生命周期和 Schema 来自 `@keel-ui/form-core` 的公开入口，Vue 组件桥接来自 `@keel-ui/form-vue`。用 `resolve_keel_imports` 获取当前安装版本的真实路径。
2. 定义 Vue 控件的值和发射事件，再通过 `connect` 与 `mapProps` 桥接字段表现。查看态需要独立渲染时用 `mapReadPretty`，由调用方注册组件后再在 JSON Schema 中引用该控件。
3. 模型通过 `createForm` 实例化。业务副作用由本实例的 effects 订阅管理；根据内核契约选择初始化、挂载或值变化时机。数组操作用 `ArrayField` 模型方法维持字段路径和校验一致性。
4. 优先用声明式 `x-reactions` 依赖与状态表达式表达纯联动。作用域以当前 kernel contract 为准；跨字段使用真实路径。业务网络请求、Vue 渲染与外部闭包保留在应用自己的集成测试中。
5. 将默认值及联动输入送入 `verify_formily_schema`，核对字段快照的显示、禁用、必填和错误；无法在 JSON 沙盒表示的控件或函数在本地 Vue 测试中验证。最后用 `validate_keel_code` 审核适配代码。

## 标准代码骨架

```ts
import { createForm } from '@keel-ui/form-core';

const form = createForm({ initialValues: { title: '' } });
const title = form.createField({ name: 'title', required: true });
await title.validate();
```

## 交付检查清单

- 检查初始建模、依赖变化、清空值、数组增删及只读态。
- 记录沙盒的静态诊断与实际执行范围，并为自定义控件的挂载和卸载保留测试。

## 失败兜底策略

- 沙盒无法执行应用扩展时，记录边界并在当前应用的 Vue 挂载测试中验证控件及真实联动。
