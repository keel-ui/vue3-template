# Keel UI v3 组件与领域包

<!-- 由 Contract IR 自动生成。执行 pnpm generate:skill-contract 更新。 -->

领域包：`@keel-ui/tokens`、`@keel-ui/utils`、`@keel-ui/hooks`、`@keel-ui/core`、`@keel-ui/table`、`@keel-ui/formily`、`@keel-ui/monaco`、`@keel-ui/echarts`、`@keel-ui/office-preview`。默认使用 `@keel-ui/components` 及其样式入口（全量 `@keel-ui/components/style.css`；`>=3.5.0` 亦提供按领域拆分的 `@keel-ui/components/{tokens,core,table,formily}.css`，无需另装子领域包）。以下按归属分组，切换到领域包须显式声明直接依赖并使用该包的样式入口。

## `@keel-ui/core`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `AuthorityDropdown` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KButton` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KCard` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KConfigProvider` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KConditionBuilder` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KCron` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KFileImport` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KMonthCalendar` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KSplitPane` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KTree` | `@keel-ui/components/style.css` | 是 | 常规 |

## `@keel-ui/table`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KEditTable` | `@keel-ui/components/style.css` | 是 | 常规 |
| `KTable` | `@keel-ui/components/style.css` | 是 | 常规 |

## `@keel-ui/formily`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KFormily` / `KeelFormily` | `@keel-ui/components/style.css` | 是 | 常规 |

## `@keel-ui/monaco`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KMonaco` | `@keel-ui/monaco/style.css` | — | 异步 |
| `KMonacoDiff` | `@keel-ui/monaco/style.css` | — | 异步 |

## `@keel-ui/echarts`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KEcharts` | `@keel-ui/echarts/style.css` | — | 异步 |

## `@keel-ui/office-preview`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KFilePreview` | `@keel-ui/office-preview/style.css` | — | 异步 |
| `KFilePreviewModal` | `@keel-ui/office-preview/style.css` | — | 异步 |

安装 peer 与组件配置请查 `resolve_keel_imports`、`get_component_schema`。完整扩展按需加载流程见 [重型扩展](../../keel-heavy-extensions/SKILL.md)。
