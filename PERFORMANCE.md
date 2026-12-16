# 默认页性能验收

## 运行两种生产构建

默认浏览器目标为 `chrome90`。在仓库根目录顺序执行两次构建，先保存各自的报告，避免输出目录被下一次构建覆盖。

```sh
pnpm test:performance
reports=$(mktemp -d)
pnpm build && cp packages/dist/page-budget.json "$reports/micro.json"
pnpm build:standalone && cp packages/dist/page-budget.json "$reports/standalone.json"
printf '%s\n' "$reports"
```

`pnpm test:performance` 检查架构、样式及预算计算逻辑。生产构建会生成并校验真实产物。切换到 `VITE_BROWSER_TARGET=baseline-widely-available` 时，在相同的浏览器目标下重新采集两个报告。

## 预算与统计范围

两个模式的默认页各允许 **4,000,000 字节 raw**。`page-budget.json` 的 `totals` 给出原始、gzip 和 Brotli 大小，`assets` 按原始字节数从大到小排列。只有 raw 参与体积上限判断。离线压缩大小仅供比较，浏览器传输量另行记录。

1. `scripts/check-build-bundle.mjs` 读取路由表，按 `/` 的重定向解析默认页，模板示例为 `/table`。计算包含 `App.vue`、路由表及默认页，独立模式额外包含 `MainLayout.vue`。
2. `scripts/check-page-budget.mjs` 从 `.vite/manifest.json` 和 `.vite/module-graph.json` 确定入口及源码归属，沿静态依赖递归收集 JS、CSS 和资源。HTML 及其本地脚本、样式等文件一并去重。其他动态路由不自动计入。
3. 若默认页依赖引入重型运行时，即使未超出体积上限也会失败。按模块图的 `engines` 和 `sources` 定位具体产物与引入位置，恢复异步边界。
4. `scripts/precompress-dist.mjs` 对至少 1,024 字节的可压缩文件生成体积更小的 `.gz`、`.br`。生产检查要求计入预算且达到阈值的可压缩文件同时具有两份非空预压缩产物。

## 更换默认页面

如果 `packages/src/router/index.ts` 保留静态路径、字符串重定向和动态导入，修改默认路由后重新构建即可。若路由由运行时生成，可明确指定页面源码入口。以下示例分别选用路由路径和相对于 `packages/` 的源码路径。

```sh
DEFAULT_ROUTE_PATH=/login pnpm build
DEFAULT_ROUTE_ENTRY=src/views/Login/index.vue pnpm build:standalone
```

`DEFAULT_ROUTE_ENTRY` 优先于 `DEFAULT_ROUTE_PATH`。分析其他页面时保存原报告并标明所选页面，交付前仍需验证真实默认页。

## 浏览器和网关

- 模板示例可通过 `pnpm exec playwright install chromium` 准备浏览器，然后执行 `node scripts/test-browser.mjs`。脚本临时构建两种模式，检查示例表格、语言、样式和挂载行为。替换示例页时同步调整路由和业务断言。
- 冷启动时记录入口 HTML、启动 CSS、静态模块与默认路由的请求，核对 Network 中的传输字节、解码字节和 `Content-Encoding`。存在预压缩文件仅能证明构建已生成对应产物。
- 门户应按生产资源前缀取回 HTML，在激活路径下导航。检查启动 CSS 在同一次挂载中只加载一次，页面局部样式随路由加载，卸载重挂后主题和语言仍正确。
- 独立部署从页面深链接刷新，确认 HTML 可回退、缺失静态资源返回 404、接口交给后端网关。切换页面后检查未使用的重型扩展无网络请求。
- 记录浏览器版本、构建模式、首个页面、宿主及接口环境。开发模式、离线体积、本地宿主夹具、真实门户和 Chrome 90 终端分别验收。

更多设计约束见[启动性能与兼容设计](docs/architecture/performance-and-compatibility.md)。
