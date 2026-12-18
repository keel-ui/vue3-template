# AI 业务自动化端到端参考工作流

本参考文档覆盖从需求澄清、OpenAPI 推导、真实 Orval 客户端静态对齐、交互预览确认、确定性编译集成、手写扩展边界、浏览器联调到二次变更生成的完整命令、AI 提示词与角色分工。

> **执行环境与调用边界（重要）**
>
> - **MCP 工具（业务微应用可直接调用）**：`infer_ui_spec`、`verify_ui_spec`、`preview_keel_schema`、`compile_ui_spec`（及资源 `keel://spec/catalog`）。
> - **`@keel-ui/ui-spec` SDK 纯函数（非 MCP 工具）**：`planRequirementContract`、`verifyOrvalClientAlignment`、`planSurfaceIntegration`。仅在 `keel-ui` 仓库脚本或显式安装了 `@keel-ui/ui-spec` 的自动化脚本中以 JS/TS 方式调用，**切勿在业务微应用中当作 MCP 工具调用**。
> - **`keel-ui` 组件库仓库命令**：第 2.1、2.2（第 2–3 步）与 2.3 节中的 `pnpm vitest run ... packages/ui-spec`、`pnpm test:mcp`、`node scripts/automation/surface-integrate.mjs`、`pnpm build:packages:publishable`、`node scripts/consumption/check-phase4-automation.mjs` 均需在 **`keel-ui` 仓库根目录**执行；纯业务微应用请使用第 2.2 节的微应用侧命令（`pnpm generate:api`、MCP 工具与工程门禁）。

## 1. 角色与责任边界

| 角色 | 必须由该角色作出的决定与验收职责 |
| --- | --- |
| **业务方** | 确认筛选条件、列顺序、展示字典、只读字段、金额展示小数位数及全部写操作（新增/编辑/删除/导出）的权限码与二次确认文案；在交互预览中签字确认页面布局与变更 Diff。 |
| **后端开发** | 提供脱敏且 `operationId` 唯一的 OpenAPI 3.x 契约，确保长整型主键与精确金额按字符串传输；明确分页入参、响应解包路径、DELETE 主键及导出 `Content-Disposition` 与 Blob 业务错误码；保证服务端 403/400 校验与前端一致。 |
| **审批人** | 确认审批状态流转前置条件、终态只读边界及退回必填意见规则；真实业务中必须由人工触发并确认审批通过/退回，禁止自动代签。 |
| **前端开发** | 运行需求契约规划、静态 Orval 对齐、安全编译集成与冲突核查；将协议不可表达逻辑收敛至独立手写扩展点（如 `hooks/use<Module>Extensions.ts`）；保留人工修改并通过类型、Lint、i18n、构建与浏览器全链路验证。 |

## 2. 端到端标准命令

### 2.1 组件库仓离线自测（仅在 `keel-ui` 仓库执行，零依赖安装、零浏览器）

```bash
# 在 keel-ui 仓库根目录执行（业务微应用不运行以下命令）
# 1. 校验协议、需求规划、Orval 静态对齐、预览 Patch、编译运行时韧性与二次生成回滚
pnpm vitest run --maxWorkers=2 packages/ui-spec

# 2. 校验 MCP 协议、specDigest 绑定、Formily 沙盒与代码严格审计
pnpm test:mcp
```

### 2.2 消费端安全集成（业务微应用 + 可选 `keel-ui` 仓脚本；默认只读 dry-run，显式 `--apply` 才写盘）

```bash
# 1. [业务微应用仓] 生成真实 Orval 客户端（仅读取本地 OpenAPI 文件）
pnpm generate:api

# 纯业务微应用（无本地 keel-ui 仓）：
# 静态阅读生成的 Orval 客户端与 schemas/*.ts 后，调用 MCP 工具 infer_ui_spec -> verify_ui_spec
# -> preview_keel_schema -> compile_ui_spec，将产出文件逐项比对并合入业务目录，最后执行：
# pnpm type-check && pnpm lint:check && pnpm check:i18n && pnpm build

# 2. [keel-ui 仓库根目录，可选自动化落盘] 先构建 @keel-ui/ui-spec，再使用模板实际导出的工厂名执行只读预演：
# 静态对齐 Orval 客户端 + 编译 + 输出新增/无变化/可安全更新/人工冲突/阻断清单与 diff
node scripts/automation/surface-integrate.mjs --dry-run \
  --consumer /path/to/microapp \
  --spec ./equipment-ledger.spec.json \
  --module EquipmentLedger \
  --api-import @/api/generated/equipment \
  --api-style factory --api-factory getApiApi \
  --client-file packages/src/api/generated/equipment/index.ts \
  --schema-dir packages/src/api/generated/equipment/schemas \
  --i18n-namespace equipmentLedger \
  --expected-digest "${SPEC_DIGEST:?请先设置预览确认摘要}"

# 3. [keel-ui 仓库根目录] 确认清单无阻断后逐文件写入，失败时检查回滚报告中的未恢复路径
node scripts/automation/surface-integrate.mjs \
  --consumer /path/to/microapp \
  --spec ./equipment-ledger.spec.json \
  --module EquipmentLedger \
  --api-import @/api/generated/equipment \
  --api-style factory --api-factory getApiApi \
  --client-file packages/src/api/generated/equipment/index.ts \
  --schema-dir packages/src/api/generated/equipment/schemas \
  --i18n-namespace equipmentLedger \
  --expected-digest "${SPEC_DIGEST:?请先设置预览确认摘要}" \
  --apply
```

### 2.3 组件库仓隔离模板消费者与真实浏览器全链路验收（仅在 `keel-ui` 仓库执行，需要依赖安装与 Playwright Chromium）

```bash
# 在 keel-ui 仓库根目录执行：先构建本轮发布包，再在仓库外隔离模板副本完成 tarball 安装、generate:api、门禁与浏览器联调
pnpm build:packages:publishable
node scripts/consumption/check-phase4-automation.mjs --report-dir /path/to/report
```

## 3. 推荐 AI 提示词模板

### 首次生成（需求澄清 -> 预览确认 -> 落盘）

> 请读取 `keel://spec/catalog` 与本仓 `orval.config.ts`。先按结构化需求清单核查字段来源、读写方向、权限码、删除目标、审批流转与金额精度（如当前环境运行在 `keel-ui` 仓自动化脚本中，可调用 `@keel-ui/ui-spec` 的 `planRequirementContract`，它不是 MCP 工具）：若缺少关键写操作确认项，仅提供只读预览并列出最小问题集交我确认，严禁猜测写操作。确认后用 MCP 工具 `infer_ui_spec` 从脱敏 OpenAPI 推导 Spec，调用 `verify_ui_spec` 记录 `specDigest`，并用 `preview_keel_schema` 展示预览。待我确认后，先在业务仓执行 `pnpm generate:api` 并静态核对真实 Orval 导出与 `schemas/*.ts`（自动化脚本可用 `@keel-ui/ui-spec` 的 `verifyOrvalClientAlignment`），再用 `compile_ui_spec` 传入 `expectedSpecDigest` 绑定同一份 Spec 编译，最后在写盘前先展示拟修改文件与 diff 清单。

### 二次需求变更（保住人工修改）

> 请在已确认的 Spec 上用 MCP 工具 `verify_ui_spec` 附带 JSON Pointer `patch`（`add`/`replace`/`remove`）新增筛选条件或调整列顺序，核对新 `specDigest` 并确认无关节点未变。重新经 `preview_keel_schema` 确认并用 `compile_ui_spec` 编译后，对比本地已有文件展示变更分类（如手头有 `keel-ui` 仓，可运行 `node scripts/automation/surface-integrate.mjs --dry-run`）：受管未改文件可更新，已人工修改的 hooks 或扩展点保持不覆盖并展示 diff，待确认后落盘并复跑 `pnpm type-check`、`pnpm lint:check`、`pnpm check:i18n` 与 `pnpm build`。

## 4. 失败定位与恢复指南

| 现象 / 诊断码 | 原因 | 定位与恢复动作 |
| --- | --- | --- |
| `KEEL_SPEC_REQ_PERMISSION_MISSING` / `KEEL_SPEC_REQ_APPROVAL_FLOW_MISSING` / `KEEL_SPEC_REQ_AMOUNT_SCALE_MISSING` | 需求缺少关键写操作权限、审批流转或金额小数精度 | 允许继续只读预览；按 `openQuestions` 与责任方确认后补全结构化契约，再解锁写操作。 |
| `KEEL_SPEC_CLIENT_MISSING_EXPORT` / `KEEL_SPEC_CLIENT_ARG_ORDER` / `KEEL_SPEC_CLIENT_RESPONSE_PATH` | Orval 实际导出名、参数顺序或返回层级与 Spec 声明漂移 | 核对真实生成客户端与 `schemas/*.ts`，修正 Spec 的 `api` / `request.args` / `request.response` 或更新后端 OpenAPI 后重跑 `pnpm generate:api`。 |
| `KEEL_SPEC_DIGEST_MISMATCH` | 编译或落盘消费的 Spec 与预览确认版本不一致 | 重新用最新 Spec 执行 `verify_ui_spec` 与预览确认，更新 `--expected-digest`。 |
| `KEEL_SPEC_INTEGRATION_CONFLICT` / `KEEL_SPEC_INTEGRATION_NO_BASELINE` | 目标文件含人工修改或缺少 `.keel-surface-manifest.json` 基线 | 工具默认跳过覆盖，人工代码原样保留；对照输出 diff 手工合入或将定制逻辑迁至独立 `hooks/use<Module>Extensions.ts`。 |
| 中途写盘报错（如磁盘只读/并发修改/符号链接） | 事务写盘前或写盘中异常 | 消费端集成器自动逆序恢复已写文件原始字节并清理新建空目录；核对错误路径排除并发修改或符号链接后重试。 |
| 导出触发 JSON 错误而不是文件下载 | 后端在 `responseType: 'blob'` 下返回 `application/json` 业务错误 | 生成 Hook 已自动检测 JSON Blob 并抛错阻止假文件下载；排查后端导出限流或参数校验后重试。 |
