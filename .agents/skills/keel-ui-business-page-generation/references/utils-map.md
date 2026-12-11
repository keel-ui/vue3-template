# Keel UI v3 工具函数

<!-- 由 Contract IR 自动生成。执行 pnpm generate:skill-contract 更新。 -->

从 `@keel-ui/utils` 具名导入。更多参数结构用 `get_component_schema` 查询。

## auth

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `createStorageAuthProvider` | `(options?: StorageAuthProviderOptions): AuthProvider` | 创建带内存缓存与跨标签页 `storage` 事件自动失效的默认权限提供者。 相比每次渲染重复 `JSON.parse(localStorage)`，缓存未变更时仅执行 O(1) Map 查找。 | `hasPermission`、`getAuthBtns`、`getBtnInfo`、`clearAuthInfo` |
| `setAuthProvider` | `(provider: AuthProvider): void` | 注入全局声明式权限提供者，替换默认的 localStorage 读取实现。 | — |
| `getAuthProvider` | `(): AuthProvider` | 获取当前生效的权限提供者实例。 | `hasPermission`、`getAuthBtns`、`getBtnInfo`、`clearAuthInfo` |
| `resetAuthProvider` | `(options?: StorageAuthProviderOptions): void` | 重置为默认的带缓存 localStorage 权限提供者。 | — |
| `getAuthBtns` | `(): AuthBtn[]` | 读取当前权限按钮列表（委托给活跃 AuthProvider）。 | — |
| `hasAuth` | `(code?: string): boolean` | 判断指定权限码是否放行（委托给活跃 AuthProvider；空权限码默认放行）。 | — |
| `getBtnInfo` | `(code?: string): AuthBtn &#124; null` | 根据权限码读取按钮元数据（委托给活跃 AuthProvider）。 | `btnCode`、`btnName` |
| `clearAuthInfo` | `(): void` | 清除本地认证相关信息（委托给活跃 AuthProvider）。 | — |

## clipboard

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `copyToClipboard` | `(text: string): Promise<boolean>` | 复制文本到剪贴板（兼容非安全上下文） | — |

## download

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `downloadFileStream` | `(stream: BlobPart, fileName: string): void` | — | — |
| `getFileNameFromContentDisposition` | `(contentDisposition?: string): string &#124; null` | — | — |
| `handleBlobResponse` | `(data: BlobPart, headers: Record<string, string>, _hasUtf8Encoding?: boolean): void` | — | — |
| `downloadFileFromUrl` | `(url: string, fileName?: string): void` | — | — |

## format

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `formatMoney` | `(amount: number &#124; string, precision?: number, separator?: string): string` | — | — |
| `formatDate` | `(date: Date &#124; string &#124; number, format?: string): string` | — | — |
| `formatFileSize` | `(bytes: number, precision?: number): string` | — | — |
| `formatDateRelative` | `(date: Date &#124; string &#124; number): string` | — | — |

## storage

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `localStorage` | `{ set(key: string, value: any): void; get<T = any>(key: string, defaultValue?: T): T &#124; null; remove(key: string): void; clear(): void; }` | 持久化存储操作。 | — |
| `sessionStorage` | `{ set(key: string, value: any): void; get<T = any>(key: string, defaultValue?: T): T &#124; null; remove(key: string): void; clear(): void; }` | 当前标签页的会话存储操作。 | — |

## url

| 导出符号 | 签名或类型 | 说明 | 返回字段 |
| --- | --- | --- | --- |
| `getUrlData` | `(url?: string, excludeKeys?: string[]): Record<string, string>` | — | — |

- `KeelThemeOptions` 已废弃，迁移到 `@keel-ui/tokens`。

- `lightenColor` 已废弃，迁移到 `@keel-ui/tokens`。

- `darkenColor` 已废弃，迁移到 `@keel-ui/tokens`。

- `applyKeelTheme` 已废弃，迁移到 `@keel-ui/tokens`。
