# 微应用 API 接入

## 更新接口

在仓库根目录用后端交付的契约替换 `openapi/openapi.json`，再执行以下命令。

```bash
pnpm generate:api
pnpm type-check
node --test scripts/api-contract.test.mjs
```

模板锁定 Orval 8.53.0。`generate:api` 使用根目录的 `orval.config.ts` 读取本地契约，依次执行 Orval、`keel-orval cleanup` 和 `pnpm format:generated`。它不会同步远端文档。生成后检查以下文件的差异，避免直接编辑生成物。

| 文件                                          | 用途                                               |
| --------------------------------------------- | -------------------------------------------------- |
| `@keel-ui/orval-config/transformer`                 | 在生成前移除空表单请求体、处理大小写冲突的操作名   |
| `packages/src/api/generated/quality/index.ts` | 接口函数、结果类型与兼容工厂                       |
| `packages/src/api/generated/quality/schemas/` | 请求与响应 DTO                                     |
| `packages/src/api/index.ts`                   | 将生成入口的导出转给 `@/api`                       |
| `packages/src/api/mutator.ts`                 | Axios 实例、请求选项、鉴权、语言、长整数和响应处理 |

`quality` 是当前配置的输出目录。接入新契约后，方法名和参数顺序以本次生成结果为准。优先给每个操作提供唯一的 `operationId`，避开兼容工厂名 `getApiApi`。

## 使用生成方法

模板自带的质量规则示例导出 `pageQualityRule`、`detailQualityRule`、`addQualityRule`、`updateQualityRule` 和 `deleteQualityRule`。新代码直接具名导入，DTO 从生成的 `schemas` 入口导入。

```ts
import { detailQualityRule, pageQualityRule } from '@/api';
import type { QualityRulePage } from '@/api/generated/quality/schemas';

// 在点击或组件生命周期内启动任务。一次查询只用一个 signal，下一次查询创建新控制器。
async function loadRules(query: QualityRulePage, signal: AbortSignal) {
  const page = await pageQualityRule(query, { signal });
  const rows = page.data ?? [];
  const id = rows[0]?.id;
  const detail =
    id === undefined ? undefined : await detailQualityRule(id, { signal });
  return { rows, total: page.totalCount ?? 0, first: detail?.data };
}
```

Orval 使用 `axios-functions` 客户端生成具名函数。配置中的 `footer` 根据最终操作名补充 `getApiApi()`，旧代码可在模块顶层解构一次。每次调用工厂都会创建一个对象，其中的函数与具名导出指向同一引用。

## 跨等待的实例归属

上例的两次请求共用一个 `AbortSignal`。首次发请求时记录当前微应用、挂载代数和激活周期，详情在 `await` 后仍归属于同一任务。组件卸载或任务被替换时，应调用对应控制器的 `abort()`。取消仍会拒绝 Promise，全局处理器不会把它显示为断网。

每个任务使用独立的控制器。同一个信号不能换实例、换挂载或换激活周期。检测到归属冲突时，从本次请求起丢弃该信号的反馈，即使使用绑定实例的请求客户端也一样。失活再激活或同模块重挂后，无法判断来源的回调也不再默认投递给当前页面。

如果**首次请求前**就要等待校验、确认框或定时器，请在任务开始时保存作用域。以下函数在组件 setup 中定义，点击时调用。等待后先检查存活，尤其要避免继续执行已过期的写操作。

```ts
import { useKeelFeedback } from '@keel-ui/components';
import { pageQualityRule } from '@/api';
import { captureFeedbackScope, runWithFeedbackScope } from '@/utils/message';

const owner = useKeelFeedback();

async function queryAfterValidation(validate: () => Promise<void>) {
  const scope = captureFeedbackScope(owner);
  await validate();
  if (!scope.isAlive()) return;
  return runWithFeedbackScope(scope, () => pageQualityRule({ pageIndex: 1 }));
}
```

`runWithFeedbackScope` 只绑定回调的同步执行段。无共享信号的多次请求需分别包住实际调用，在整个异步函数外包一层无法跨越内部的 `await`。反馈隔离不会自动取消网络请求。

## 请求与错误

- 生成方法将最后一个可选参数交给 `customInstance`。在这里传入 `signal`、`headers` 等选项，和请求体、路径参数分开。请求头会合并，其他同名选项会覆盖生成配置。当前封装会把 DELETE 请求的 `params` 移入请求体。
- JSON 成功响应直接返回响应体，保留后端定义的 `data`、`totalCount` 等字段。普通 JSON 对象中显式的 `success === false` 会触发业务错误并拒绝 Promise。业务代码在 `await` 成功后处理结果，在 `finally` 恢复加载状态。
- 全局处理器负责提示业务、HTTP 和网络错误。仅在业务自行接管提示时传入 `skipBusinessError: true`（仅业务错误）或 `skipErrorHandler: true`（全部错误）。这两项不会把失败请求变为成功。
- 对 JSON 字符串响应，`json-bigint` 将长整数保留为字符串。雪花 ID 在 OpenAPI 中声明为 `type: string`，从响应到路由、请求体保持原值。不要经过 `Number()`、`parseInt()` 或一元加号。分页数值仍按生成类型处理。

## 二进制下载

模板自带质量规则契约没有下载接口。下面的 `readAttachment` 来自契约测试的临时样例，实际项目请替换成生成的导出。后端成功响应使用文件媒体类型和 `format: binary`，例如以下 OpenAPI 片段。

```yaml
responses:
  '200':
    description: 文件
    content:
      application/octet-stream:
        schema:
          type: string
          format: binary
```

核对生成方法中已有 `responseType: 'blob'` 和 `customInstance<Blob>`。当前封装返回 `{ data, headers }`，将文件和响应头一起交给 Keel 下载工具。

```ts
import { handleBlobResponse } from '@keel-ui/utils';
import { readAttachment } from '@/api';

async function saveAttachment(id: string, signal: AbortSignal) {
  const file = await readAttachment(id, { signal });
  handleBlobResponse(file.data, file.headers);
}
```

如果生成配置缺少二进制标识，优先修正 OpenAPI 并重新生成。临时在最后一个参数传 `{ responseType: 'blob' }` 仅改变运行时请求，仍需核对返回类型。避免依赖 URL 中的 `download`、`downLoad` 或 `export` 触发兼容逻辑。

跨域下载时服务端需通过 `Access-Control-Expose-Headers` 暴露 `Content-Disposition`，供工具解析文件名。HTTP 失败时全局处理器可从 Blob 中提取 JSON 错误信息。HTTP 200 返回的 Blob 不会经过 JSON 业务错误判断，服务端应以失败状态码返回下载错误。

## 测试边界

`node --test scripts/api-contract.test.mjs` 在临时目录用合成契约执行项目配置，通过 TypeScript 编译调用示例，再用内存 Axios 适配器验证导出、长 ID、请求体、请求选项、错误传播和 Blob 响应。测试不读写业务契约和真实生成目录，也不调用后端。实际项目的接口变更仍需执行生成、类型检查和业务联调。
