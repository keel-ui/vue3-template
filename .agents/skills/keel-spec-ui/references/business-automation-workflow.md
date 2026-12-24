# AI 业务自动化端到端参考工作流

本参考文档覆盖从需求澄清、OpenAPI 推导、真实 Orval 客户端静态对齐、交互预览确认、确定性编译集成、手写扩展边界、浏览器联调到二次变更生成的完整命令、AI 提示词与角色分工。

在微应用根目录使用已安装的 `@keel-ui/mcp`，无需检出组件库仓库。MCP 工具 `infer_ui_spec`、`verify_ui_spec`、`preview_keel_schema` 和 `compile_ui_spec` 全部只读。CLI 负责识别本地工程与受管写入。自建自动化可按需导入 `@keel-ui/ui-spec` 的 SDK 函数 `planRequirementContract`、`verifyOrvalClientAlignment`、`planSurfaceIntegration`、`reviewSurface`、`createSurfaceHistory`、`mergeSurfaceSources` 和 `checkSurfaceReview`，禁止将它们当作 MCP 工具调用。

## 1. 角色与责任边界

| 角色 | 必须由该角色作出的决定与验收职责 |
| --- | --- |
| **业务方** | 确认筛选条件、列顺序、展示字典、只读字段、金额展示小数位数及全部写操作（新增/编辑/删除/导出）的权限码与二次确认文案；在交互预览中签字确认页面布局与变更 Diff。 |
| **后端开发** | 提供脱敏且 `operationId` 唯一的 OpenAPI 3.x 契约，确保长整型主键与精确金额按字符串传输；明确分页入参、响应解包路径、DELETE 主键及导出 `Content-Disposition` 与 Blob 业务错误码；保证服务端 403/400 校验与前端一致。 |
| **审批人** | 确认审批状态流转前置条件、终态只读边界及退回必填意见规则；真实业务中必须由人工触发并确认审批通过/退回，禁止自动代签。 |
| **前端开发** | 运行需求契约规划、静态 Orval 对齐、安全编译集成与冲突核查；将协议不可表达逻辑收敛至独立手写扩展点（如 `hooks/use<Module>Extensions.ts`）；保留人工修改并通过类型、Lint、i18n、构建与浏览器全链路验证。 |

## 2. 端到端标准命令

### 2.1 离线确认本地能力

核对微应用已直接安装 `@keel-ui/mcp`（确认 `node_modules/@keel-ui/mcp/package.json` 存在，必要时直接用 `node ./node_modules/@keel-ui/mcp/bin/keel-mcp.js` 防止本地缺包时 `pnpm exec` 静默回退到全局 PATH）。对照本 Skill 下的 `references/surface-contract.json` 与帮助返回的 `contract`。检查 `contractVersion`、`capabilities`、`options`。缺包、版本不符或能力未知时停止，按工程锁文件恢复匹配依赖后重试。不要调用全局工具或用 `npx` 临时下载。

以下示例默认使用元包。显式领域包模式在工程检查、预演和应用三步都加 `--import-mode domain`。

```bash
pnpm exec keel-mcp surface --help --json
pnpm exec keel-mcp surface --consumer . --check --contract-version 1.0.0 --require-capability preview --json
```

`--check` 验证工程配置与依赖。使用领域包、工厂导出等能力前，用相应名称替换 `preview` 后复查。成功退出仍需核对各阶段 `stages`，区分通过、失败、未运行与受阻。失败先看 `diagnostics` 的路径、错误码与消息。

### 2.2 确认交互并预演工程改动

已有脱敏 OpenAPI 时，按项目配置执行 `pnpm generate:api`，核对真实 Orval 导出。通过 MCP 推导、验证和预览同一份 Spec。将用户确认的 `specDigest` 保存到环境变量 `SPEC_DIGEST`。下例按工厂导出演示，请替换成微应用实际的路径、工厂名和命名空间。具名导出使用 `--api-style named`，去掉 `--api-factory`。

```bash
pnpm exec keel-mcp surface --consumer . --contract-version 1.0.0 --dry-run --json \
  --spec ./equipment-ledger.spec.json --requirement ./equipment-ledger.requirement.json \
  --module EquipmentLedger \
  --api-import @/api/generated/equipment \
  --api-style factory --api-factory getApiApi \
  --client-file packages/src/api/generated/equipment/index.ts \
  --schema-dir packages/src/api/generated/equipment/schemas \
  --i18n-namespace equipmentLedger \
  --expected-digest "${SPEC_DIGEST:?请先设置预览确认摘要}"
```

默认打印计划与差异。仅需概览时附加 `--summary`。单独查看编译结果时改用 `--file index.vue`。二次生成需保留已排版文件中的合法标题与三语词条手改时，传入 `--base-spec <上一版 Spec>`（要求契约具备 `merge` 能力），同字段冲突或不可证明手改会报 `KEEL_SPEC_MERGE_CONFLICT` 并拒绝写入，应用时必须传入 `--expected-delivery-digest`。应用前务必看过完整差异，核对 `passed` 和 `plan.canApplyCleanly`。默认跳过人工冲突，需要整批无冲突时预演和应用都加 `--strict-conflicts`。

### 2.3 显式确认后应用

把本轮确认的 `deliveryDigest` 设为 `DELIVERY_DIGEST`。复用预演输入，需求、Spec、客户端、DTO、编译选项、工具版本或目标文件变化后须重新预演并确认。

```bash
pnpm exec keel-mcp surface --consumer . --contract-version 1.0.0 --json \
  --spec ./equipment-ledger.spec.json --requirement ./equipment-ledger.requirement.json \
  --module EquipmentLedger \
  --api-import @/api/generated/equipment \
  --api-style factory --api-factory getApiApi \
  --client-file packages/src/api/generated/equipment/index.ts \
  --schema-dir packages/src/api/generated/equipment/schemas \
  --i18n-namespace equipmentLedger \
  --expected-digest "${SPEC_DIGEST:?请先设置预览确认摘要}" \
  --apply --expected-delivery-digest "${DELIVERY_DIGEST:?请先核对本轮预演摘要}"
```

本地集成器从生成文件的实际位置按 tsconfig 解析导入，核对目标工程直接依赖、真实导出、参数与响应。显式再导出必须能追溯到受检客户端。真实 API 交付必须提供需求原文，核对模块、接口 operationId 与原始导出，以及按钮权限和确认提示。自动加载的数据源只能关联读接口。旧式独立写数据源先改为显式动作 API。待确认写字段或操作仅可只读预览。

### 2.4 中断恢复

仅在写入异常中断后，在原机、同一工程根目录执行恢复。

```bash
pnpm exec keel-mcp surface --consumer . --contract-version 1.0.0 --require-capability recover --recover --json
```

对照 `recovery.restored` 和 `recovery.preserved` 复核外部编辑。活动锁、凭证丢失或日志校验失败时保留现场，不手动删除锁目录。

## 3. 推荐 AI 提示词模板

### 首次生成（需求澄清 -> 预览确认 -> 落盘）

> 请读取 `keel://spec/catalog` 与本仓 `orval.config.ts`。先按结构化需求清单核查字段来源、读写方向、权限码、删除目标、审批流转与金额精度。若缺少关键写操作确认项，仅提供只读预览并列出最小问题集交我确认，严禁猜测写操作。确认后用 MCP 工具 `infer_ui_spec` 从脱敏 OpenAPI 推导 Spec，调用 `verify_ui_spec` 记录 `specDigest`，并用 `preview_keel_schema` 展示预览。待我确认后，先在业务仓执行 `pnpm generate:api` 并静态核对真实 Orval 导出与 `schemas/*.ts`，再用 `compile_ui_spec` 传入 `expectedSpecDigest` 绑定同一份 Spec 编译，用本地 CLI 预演，并在写盘前先展示拟修改文件与 diff 清单。

### 二次需求变更（保住人工修改）

> 请在已确认的 Spec 上用 MCP 工具 `verify_ui_spec` 附带 JSON Pointer `patch`（`add`/`replace`/`remove`）新增筛选条件或调整列顺序，核对新 `specDigest` 并确认无关节点未变。重新经 `preview_keel_schema` 确认并用 `compile_ui_spec` 编译后，按第 2 节用本地 CLI 重新预演并展示变更分类。受管未改文件可更新，已人工修改的 hooks 或扩展点保持不覆盖并展示 diff，待确认后落盘并复跑 `pnpm type-check`、`pnpm lint:check`、`pnpm check:i18n` 与 `pnpm build`。

## 4. 失败定位与恢复指南

| 现象 / 诊断码 | 原因 | 定位与恢复动作 |
| --- | --- | --- |
| `KEEL_SPEC_REQ_PERMISSION_MISSING` / `KEEL_SPEC_REQ_APPROVAL_FLOW_MISSING` / `KEEL_SPEC_REQ_AMOUNT_SCALE_MISSING` | 需求缺少关键写操作权限、审批流转或金额小数精度 | 允许继续只读预览；按 `openQuestions` 与责任方确认后补全结构化契约，再解锁写操作。 |
| `KEEL_SPEC_CLIENT_MISSING_EXPORT` / `KEEL_SPEC_CLIENT_ARG_ORDER` / `KEEL_SPEC_CLIENT_RESPONSE_PATH` | Orval 实际导出名、参数顺序或返回层级与 Spec 声明漂移 | 核对真实生成客户端与 `schemas/*.ts`，修正 Spec 的 `api` / `request.args` / `request.response` 或更新后端 OpenAPI 后重跑 `pnpm generate:api`。 |
| `KEEL_SPEC_PROJECT_*` | 导入、依赖、客户端来源或类型证据不足 | 核对安装版本、目标工程 tsconfig、真实 Orval 导出及其引用的 DTO，不执行客户端模块。 |
| `KEEL_SPEC_DELIVERY_MISMATCH` | 缺少交付确认或已确认内容发生变化 | 用相同选项重新预演并检查差异，确认新 `deliveryDigest`。 |
| `KEEL_SPEC_DIGEST_MISMATCH` | 编译或落盘消费的 Spec 与预览确认版本不一致 | 重新用最新 Spec 执行 `verify_ui_spec` 与预览确认，更新 `--expected-digest`。 |
| `KEEL_SPEC_INTEGRATION_CONFLICT` / `KEEL_SPEC_INTEGRATION_NO_BASELINE` | 目标文件含人工修改或缺少 `.keel-surface-manifest.json` 基线 | 工具默认跳过覆盖，人工代码原样保留；对照输出 diff 手工合入或将定制逻辑迁至独立 `hooks/use<Module>Extensions.ts`。 |
| 中途写盘报错（如磁盘只读/并发修改/符号链接） | 事务写盘前或写盘中异常 | 消费端集成器自动逆序恢复已写文件原始字节并清理新建空目录；核对错误路径排除并发修改或符号链接后重试。 |
| 导出触发 JSON 错误而不是文件下载 | 后端在 `responseType: 'blob'` 下返回 `application/json` 业务错误 | 生成 Hook 已自动检测 JSON Blob 并抛错阻止假文件下载；排查后端导出限流或参数校验后重试。 |

> 页面内按需接入受控页面助手（`@keel-ui/app-runtime/agent`）及微应用试点升级与回退流程，请参阅 `/guide/agent-runtime` 与 `/guide/agent-rollout`。
