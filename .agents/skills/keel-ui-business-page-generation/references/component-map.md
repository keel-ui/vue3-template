# Keel UI v3 组件与领域包

<!-- 由 Contract IR 自动生成。执行 pnpm generate:skill-contract 更新。 -->

领域包：`@keel-ui/tokens`、`@keel-ui/utils`、`@keel-ui/hooks`、`@keel-ui/core`、`@keel-ui/table`、`@keel-ui/formily`、`@keel-ui/monaco`、`@keel-ui/echarts`、`@keel-ui/sheet`、`@keel-ui/office-preview`。聚合入口：`@keel-ui/components`。

## `@keel-ui/core`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `AuthorityDropdown` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KButton` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KCard` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KConfigProvider` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KConditionBuilder` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KCron` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KFileImport` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KMonthCalendar` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KSplitPane` | `@keel-ui/core/style.css` | 是 | 常规 |
| `KTree` | `@keel-ui/core/style.css` | 是 | 常规 |

## `@keel-ui/table`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KEditTable` | `@keel-ui/table/style.css` | 是 | 常规 |
| `KTable` | `@keel-ui/table/style.css` | 是 | 常规 |

## `@keel-ui/formily`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KFormily` / `KeelFormily` | `@keel-ui/formily/style.css` | 是 | 常规 |

## `@keel-ui/monaco`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KMonaco` | `@keel-ui/monaco/style.css` | — | 异步 |
| `KMonacoDiff` | `@keel-ui/monaco/style.css` | — | 异步 |

## `@keel-ui/echarts`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KEcharts` | `@keel-ui/echarts/style.css` | — | 异步 |

## `@keel-ui/sheet`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KSheet` | `@keel-ui/sheet/style.css` | — | 异步 |

## `@keel-ui/office-preview`

| 组件 | 样式入口 | 聚合包公开 | 加载 |
| --- | --- | --- | --- |
| `KFilePreview` | `@keel-ui/office-preview/style.css` | — | 异步 |
| `KFilePreviewModal` | `@keel-ui/office-preview/style.css` | — | 异步 |

安装 peer 与组件配置请查 `resolve_keel_imports`、`get_component_schema`。完整扩展按需加载流程见 [重型扩展](../../keel-heavy-extensions/SKILL.md)。
