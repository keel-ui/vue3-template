# Keel UI v3 Hooks 与常量

<!-- 由 Contract IR 自动生成。执行 pnpm generate:skill-contract 更新。 -->

从 `@keel-ui/hooks` 具名导入。更多参数结构用 `get_component_schema` 查询。

## useFullscreen

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `useFullscreen` | `(target: Target, options?: UseFullscreenOptions): UseFullscreenReturn` | 管理 DOM 全屏的 Hook | `isFullscreen`、`enterFullscreen`、`exitFullscreen`、`toggleFullscreen`、`isEnabled` |

## useLoading

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `useLoading` | `(initialValue?: boolean): UseLoadingReturn` | — | `loading`、`setLoading`、`toggleLoading`、`withLoading` |

## usePollingTask

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `usePollingTask` | `(task: (context: PollingContext) => Promise<void> &#124; void, options?: UsePollingTaskOptions): UsePollingTaskReturn` | 通用轮询调度 Hook | `isActive`、`isRunning`、`currentInterval`、`generation`、`start`、`stop`、`restart`、`runNow`、`setInterval` |

## useTableHeight

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `KTABLE_PAGINATION_HEIGHT` | `48` | KTable 分页区域默认高度 | — |
| `KTABLE_TOOLBAR_HEIGHT` | `48` | KTable 工具栏默认高度 | — |
| `KEDITTABLE_ADD_BTN_HEIGHT` | `40` | KEditTable 添加按钮区域默认高度 | — |
| `useTableHeight` | `(tableAreaRef: Ref<ElementOrComponent>, options?: UseTableHeightOptions): UseTableHeightReturn` | 表格高度计算 Hook | `tableHeight`、`isReady`、`recalculateHeight` |

## useTreeHeight

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `KTREE_SEARCH_HEIGHT` | `48` | KTree 默认搜索框高度常量（对应默认 `size="small"` 输入框与默认 `12px` 上下内边距） | — |
| `useTreeHeight` | `<T extends TreeHeightTarget = TreeHeightTarget>(treeAreaRef: Ref<T>, options?: UseTreeHeightOptions): UseTreeHeightReturn` | 树高度计算 Hook | `treeHeight`、`isReady`、`recalculateHeight` |

## useUrlState

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `useUrlState` | `(options?: UseUrlStateOptions): UseUrlStateReturn` | URL Query 状态管理 Hook | `state`、`setState`、`clearKeys`、`clearState` |
