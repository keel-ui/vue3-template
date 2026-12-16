import { defineConfig } from 'orval'

export default defineConfig({
  // 微应用相关API
  quality: {
    input: {
      target: './openapi/openapi.json',
      override: {
        transformer: './scripts/api-transformer.cjs',
      },
    },
    output: {
      // 直接生成具名方法，不解析或替换生成代码中的函数体。
      target: './packages/src/api/generated/quality/index.ts',
      schemas: './packages/src/api/generated/quality/schemas',
      client: clients => {
        const axios = clients['axios-functions'];
        return {
          ...axios,
          footer(context) {
            // 以 Orval 最终方法名生成旧工厂，避免每次调用创建所有请求函数。
            const names = context.operationNames;
            if (names.includes('getApiApi')) throw new Error('operationId 与兼容工厂 getApiApi 冲突');
            // 避免 operationId 生成的 <Op>Result 类型与后端同名 Schema（如 PageResult）在同文件冲突。
            const usedTypeNames = new Set(
              (context.operations ?? []).flatMap((op) =>
                op.imports.map((item) => item.alias ?? item.name)
              )
            );
            const rawTypes = axios.footer?.(context) ?? '';
            const types = rawTypes.replace(
              /^export type (\w+)\s*=/gm,
              (match, typeName: string) => {
                let resolvedName = typeName;
                if (usedTypeNames.has(resolvedName)) {
                  resolvedName = `${typeName}Return`;
                  let index = 2;
                  while (usedTypeNames.has(resolvedName)) {
                    resolvedName = `${typeName}Return${index++}`;
                  }
                }
                usedTypeNames.add(resolvedName);
                return resolvedName === typeName ? match : `export type ${resolvedName} =`;
              }
            );
            return types + '\nexport const getApiApi = () => ({ ' + names.join(', ') + ' });\n';
          },
        };
      },
      mode: 'single',
      override: {
        mutator: {
          path: './packages/src/api/mutator.ts',
          name: 'customInstance'
        },
        options: true,
        // 自定义操作名称，简化命名
        operationName: (operation: any, route: string, verb: string) => {
          // 使用原始的 operationId 作为基础，如果存在的话
          if (operation.operationId) {
            // 直接使用 operationId，确保唯一性
            return operation.operationId;
          }

          // 如果没有 operationId，则根据路由生成
          const cleanRoute = route.replace(/^\/api/, '');
          const pathSegments = cleanRoute.split('/').filter(Boolean);
          // 处理特殊路径参数
          const processedSegments = pathSegments.map((segment) => {
            if (segment.startsWith('{') && segment.endsWith('}')) {
              return 'ById';
            }
            return segment.charAt(0).toUpperCase() + segment.slice(1);
          });
          // 生成操作名称，确保唯一性
          const operationName = verb.charAt(0).toUpperCase() + verb.slice(1) + processedSegments.join('');
          return operationName;
        },
        // 简化类型命名
        components: {
          schemas: {
            suffix: ''
          },
          responses: {
            suffix: 'Response'
          },
          parameters: {
            suffix: 'Params'
          },
          requestBodies: {
            suffix: 'Request'
          }
        }
      }
    }
  }
})
