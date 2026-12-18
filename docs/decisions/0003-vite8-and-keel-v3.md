# 0003. Keel UI v3 微应用采用 Vite 8 和独立 CSS 入口

## 状态

已接受，2026-12-14。取代 [0001](./0001-keel-ui-official-plugin.md) 中的旧组件插件方案，保留 [0002](./0002-chrome90-and-low-spec-baseline.md) 的终端基线。

## 决策依据

Keel UI v3 的轻量组件支持公开根入口具名导入。旧隔离插件已退役。微应用被门户载入时，宿主会将 HTML 引用的样式内联。若路由同时依赖同一 CSS，浏览器可能再次请求该文件。旧模板依赖构建工具内部代码的拼写和压缩格式，升级时很容易失效。

## 实施

- 应用包统一声明 Vite。生产使用 Rolldown 和默认代码分割，保留路由与三个独立重型扩展的动态入口。微应用构建使用部署前缀，独立部署使用根路径，两种产物都保留 qiankun 生命周期。
- `packages/src/styles/entry.css` 按顺序加载 Ant Design Vue 重置样式、应用基础样式、Keel Token 和轻量组件样式。应用入口和业务路由不再重复引入这些全局样式。
- `@keel-ui/vite-config` 的 `createQiankunCssReusePlugin` 通过 `transformIndexHtml` 注入样式链接。开发模式链接源码，生产模式使用独立 CSS 输入生成的带散列文件名。宿主挂载时可内联，重新挂载可再次注入。页面 CSS 仍由 Vite 随路由加载。
- `@keel-ui/vite-config` 的 `createBundleGraphPlugin` 从构建输出记录源码、重型依赖与 JS 产物的对应关系。预算检查读取该记录和 Vite manifest，按文件去重。入口或默认路由提前带入重型扩展时构建失败。
- 生产构建默认将 JS 与 CSS 编译到 Chrome 90。仅面向现代浏览器的项目可设置 `VITE_BROWSER_TARGET=baseline-widely-available`。动态主题依赖的 CSS 变量和运行时方法仍需单独验证。

## 验收

依次运行 `pnpm test:performance`、`pnpm build`、`pnpm build:standalone`。两种构建共享输出目录，比较时先保存各自的 `packages/dist/page-budget.json`。默认页面原始资源预算为 4,000,000 字节。

在独立页面和门户中分别检查初次加载、切换路由、卸载后回到原应用。确认公共样式只请求一次，懒页面样式按需生效，切换时其他应用的主题与表格样式不受影响。实际门户和 Chrome 90 验收结果单独记录。
