# 启动性能与浏览器兼容设计

## 构建目标

微应用和独立部署共用 `packages/vite.config.ts`。默认将 JavaScript 和 CSS 的编译目标设为 `chrome90`。已确认终端范围的新项目可以选择 `VITE_BROWSER_TARGET=baseline-widely-available`。切换时需同时复测两种运行方式，仍有 Chrome 90 用户的项目保留默认值。

编译目标只控制语法转换。`@keel-ui/app-runtime/polyfills/chrome90` 在应用启动前按需补齐缺失的数组方法。新增浏览器 API 时要在目标终端验证。主色透明态可以用 `rgba(var(--primary-color-rgb), 0.1)` 派生，RGB 通道随主题更新，避免旧浏览器丢失交互色。

## 入口、路由与缓存

- `main.ts` 连接 qiankun 生命周期。`@keel-ui/app-runtime` 先初始化语言，再加载 `App.vue` 和路由，按挂载周期创建 Router 与 Pinia，并在卸载时清理监听、状态和挂载实例。
- 门户使用宿主提供的 `routerBase` 或 `VITE_ACTIVE_RULE`，独立部署使用根路径。`MainLayout.vue` 保持异步，门户模式复用宿主导航。`usePageKeepAliveMax` 统一约束页面缓存，低配设备和 Chrome 90 上限 2 页，常规设备上限 6 页。
- 页面在路由声明处使用 `() => import(...)`。Vite 8 使用 Rolldown 按实际依赖图分包。禁止用 `manualChunks` 将多个按需库聚合，避免一个页面引入其他功能的实现。
- Keel UI v4 采用「1 + 3」。日常从 `@keel-ui/components` 具名导入轻量组件，避免全量注册。Monaco、ECharts、Office Preview 分别按需安装独立包，并在功能显示时才挂载异步组件。避免在入口、布局、全局状态或默认页静态链中引入重型引擎。

## 全局样式只加载一次

`packages/src/styles/entry.css` 依次引入应用基础 Less、Keel Token 和轻量组件样式。不要引入旧版 Ant Design Vue 的 reset.css。`@keel-ui/vite-config` 的 `createQiankunCssReusePlugin` 在开发时将源码链接写入 HTML，生产时将该文件作为独立输入，向 HTML 注入带内容散列的样式链接。

qiankun 可以将 HTML 引用的样式内联。若应用脚本再次静态导入启动样式，路由预加载可能重复请求该文件。因此构建会检查启动样式只对应一个 CSS 产物，并拒绝 JS 块再次引用。页面样式继续通过 SFC 的 scoped Less 随路由加载。

## 生产验收

`@keel-ui/vite-config` 的 `createBundleGraphPlugin` 输出模块与产物的对应关系。预算检查结合 Vite manifest 和 HTML 引用统计默认页，两个部署模式均以 4,000,000 字节原始资源为上限。独立部署额外计入布局。详见[性能验收步骤](../../PERFORMANCE.md)。

在宿主中反复执行挂载、切换、卸载和重挂载，检查主题与语言隔离、历史导航、懒加载样式和表格交互。再用目标浏览器核验独立部署深链接和低配终端缓存表现。分别记录本地模拟宿主、真实门户和目标浏览器结果。

相关决策见 [Chrome 90 与低配终端](../decisions/0002-chrome90-and-low-spec-baseline.md) 和 [Vite 8 与独立 CSS 入口](../decisions/0003-vite8-and-keel-v3.md)。
