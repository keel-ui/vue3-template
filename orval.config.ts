import { defineKeelOrvalConfig } from '@keel-ui/orval-config';

/** 声明业务 OpenAPI 契约与输出目录；公共转换器、类型防冲突及命名规范由 @keel-ui/orval-config 统一维护。 */
export default defineKeelOrvalConfig({
  quality: {
    input: './openapi/openapi.json',
    target: './packages/src/api/generated/quality/index.ts',
    schemas: './packages/src/api/generated/quality/schemas',
    mutator: {
      path: './packages/src/api/mutator.ts',
      name: 'customInstance',
    },
  },
});
