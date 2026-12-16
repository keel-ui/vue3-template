/**
 * Orval API 转换器
 *
 * 在代码生成与 Orval OpenAPI 规范校验之前修正后端文档插件常见的契约缺陷：
 * 1. 仅遍历标准 HTTP 方法，避免误处理 Path Item 级 `parameters` / `servers` 等非操作字段。
 * 2. 自动补全路径模板 `{param}` 中缺失的 `in: 'path'` 参数声明（兼容 path 级与本地 `$ref` 参数）。
 * 3. 修正路径参数缺失 `required: true` 的声明，并移除重复参数。
 * 4. 移除空的 `application/x-www-form-urlencoded` 请求体，避免生成无用函数参数。
 * 5. 重命名大小写不敏感冲突的重复 `operationId`。
 *
 * @param {Object} schema - 解析后的 OpenAPI 规范对象
 * @returns {Object} - 处理后的 OpenAPI 规范对象
 */
const HTTP_METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);

/**
 * 从 OpenAPI 路径模板中提取去重后的路径参数名列表。
 *
 * @param {string} routePath - OpenAPI 路径，例如 `/transfer-sources/{sourceId}/upload`
 * @returns {string[]} - 路径参数名数组
 */
function extractPathParams(routePath) {
  const names = [];
  const seen = new Set();
  for (const match of String(routePath).matchAll(/\{([^{}]+)\}/g)) {
    const name = match[1].trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }
  return names;
}

/**
 * 解析本地 `#/components/parameters/...` 参数引用，无法解析时返回原对象。
 *
 * @param {Object} parameter - OpenAPI Parameter 或 Reference 对象
 * @param {Object} schema - 根 OpenAPI 规范对象
 * @returns {Object | null} - 解析后的参数对象
 */
function resolveParameter(parameter, schema) {
  if (!parameter || typeof parameter !== 'object') {
    return null;
  }
  if (typeof parameter.$ref !== 'string') {
    return parameter;
  }
  const prefix = '#/components/parameters/';
  if (!parameter.$ref.startsWith(prefix)) {
    return parameter;
  }
  const rawName = parameter.$ref.slice(prefix.length).replace(/~1/g, '/').replace(/~0/g, '~');
  let key;
  try {
    key = decodeURIComponent(rawName);
  } catch {
    key = rawName;
  }
  const target = schema?.components?.parameters?.[key] ?? schema?.components?.parameters?.[rawName];
  return target && typeof target === 'object' ? target : parameter;
}

/**
 * 清理单个参数数组：过滤无效项、修正 path 参数的 `required: true`，并按 `in:name` 去重。
 *
 * @param {Array} parameters - 参数数组
 * @param {Object} schema - 根 OpenAPI 规范对象
 * @param {string} contextLabel - 日志上下文标识
 * @returns {Array} - 清洗后的参数数组
 */
function normalizeParameters(parameters, schema, contextLabel) {
  const seen = new Set();
  return parameters.filter((parameter) => {
    if (!parameter || typeof parameter !== 'object') {
      return false;
    }
    const resolved = resolveParameter(parameter, schema);
    if (!resolved) {
      return false;
    }
    if (!parameter.$ref && parameter.in === 'path' && parameter.required !== true) {
      console.log(`[Transformer] 补全路径参数 required=true (${parameter.name}): ${contextLabel}`);
      parameter.required = true;
    }
    if (typeof resolved.in === 'string' && typeof resolved.name === 'string' && resolved.in && resolved.name) {
      const key = `${resolved.in}:${resolved.name}`;
      if (seen.has(key)) {
        console.log(`[Transformer] 移除重复参数 ${resolved.name}: ${contextLabel}`);
        return false;
      }
      seen.add(key);
    }
    return true;
  });
}

/**
 * 判断参数列表集合中是否已声明指定路径参数（兼容本地 `$ref`）。
 *
 * @param {Array<Array>} parameterLists - path 级与 operation 级参数数组列表
 * @param {string} paramName - 路径参数名
 * @param {Object} schema - 根 OpenAPI 规范对象
 * @returns {boolean} - 是否已声明
 */
function hasPathParameter(parameterLists, paramName, schema) {
  return parameterLists.some((list) =>
    list.some((parameter) => {
      const resolved = resolveParameter(parameter, schema);
      return Boolean(resolved && resolved.in === 'path' && resolved.name === paramName);
    })
  );
}

/**
 * 若后端插件误将路径参数写入 multipart/form-data 请求体属性中，尽量复用其描述文案。
 *
 * @param {Object} operation - OpenAPI 操作对象
 * @param {string} paramName - 路径参数名
 * @returns {string} - 参数描述
 */
function inferPathParamDescription(operation, paramName) {
  const multipartSchema = operation?.requestBody?.content?.['multipart/form-data']?.schema;
  const desc = multipartSchema?.properties?.[paramName]?.description;
  if (typeof desc === 'string' && desc.trim() && desc.trim() !== 'No comments found.') {
    return desc.trim();
  }
  return 'Auto-generated path parameter by transformer';
}

module.exports = (schema) => {
  const paths = schema.paths || {};
  const operations = [];

  Object.keys(paths).forEach((path) => {
    const pathItem = paths[path];
    if (!pathItem || typeof pathItem !== 'object' || Array.isArray(pathItem)) {
      return;
    }

    if (Array.isArray(pathItem.parameters)) {
      pathItem.parameters = normalizeParameters(pathItem.parameters, schema, `PATH ${path}`);
    }

    const pathParams = extractPathParams(path);
    const pathLevelParameters = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];

    Object.keys(pathItem).forEach((method) => {
      if (!HTTP_METHODS.has(method.toLowerCase())) {
        return;
      }
      const operation = pathItem[method];
      if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
        return;
      }

      const contextLabel = `${method.toUpperCase()} ${path}`;
      operations.push({ path, method, operation });

      if (Array.isArray(operation.parameters)) {
        operation.parameters = normalizeParameters(operation.parameters, schema, contextLabel);
      }

      if (pathParams.length > 0) {
        const operationParameters = Array.isArray(operation.parameters) ? operation.parameters : [];
        pathParams.forEach((paramName) => {
          if (hasPathParameter([pathLevelParameters, operationParameters], paramName, schema)) {
            return;
          }
          if (!Array.isArray(operation.parameters)) {
            operation.parameters = operationParameters;
          }
          console.log(`[Transformer] 自动补全缺失的路径参数 ${paramName}: ${contextLabel}`);
          operation.parameters.push({
            name: paramName,
            in: 'path',
            required: true,
            schema: {
              type: 'string',
            },
            description: inferPathParamDescription(operation, paramName),
          });
        });
      }

      // 检查操作是否包含 requestBody
      if (operation.requestBody && operation.requestBody.content) {
        const content = operation.requestBody.content;

        // 检查是否为 x-www-form-urlencoded 类型
        if (content['application/x-www-form-urlencoded']) {
          const mediaType = content['application/x-www-form-urlencoded'];

          // 检查 schema 是否为空（类型为 object，但无任何属性定义）
          if (
            mediaType.schema &&
            mediaType.schema.type === 'object' &&
            (!mediaType.schema.properties || Object.keys(mediaType.schema.properties).length === 0)
          ) {
            console.log(`[Transformer] 移除空 requestBody: ${contextLabel}`);
            delete operation.requestBody;
          }
        }
      }
    });
  });

  const duplicateOperationIds = new Map();
  operations.forEach(({ path, method, operation }) => {
    if (!operation.operationId) {
      return;
    }

    const normalizedId = String(operation.operationId).toLowerCase();
    if (!duplicateOperationIds.has(normalizedId)) {
      duplicateOperationIds.set(normalizedId, []);
    }

    duplicateOperationIds.get(normalizedId).push({ path, method, operation });
  });

  duplicateOperationIds.forEach((group) => {
    if (group.length <= 1) {
      return;
    }

    // 保留更符合现有命名习惯的 lowerCamelCase，其余冲突项追加路径后缀。
    group.sort((a, b) => {
      const aStartsLower = /^[a-z]/.test(a.operation.operationId || '') ? 0 : 1;
      const bStartsLower = /^[a-z]/.test(b.operation.operationId || '') ? 0 : 1;
      if (aStartsLower !== bStartsLower) {
        return aStartsLower - bStartsLower;
      }

      const aKey = `${a.method}:${a.path}`;
      const bKey = `${b.method}:${b.path}`;
      return aKey.localeCompare(bKey);
    });

    group.slice(1).forEach(({ path, method, operation }) => {
      const originalOperationId = String(operation.operationId);
      const pathSuffix = path
        .split('/')
        .filter(Boolean)
        .map((segment) => segment.replace(/[{}]/g, ''))
        .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
        .join('');
      const uniqueOperationId = `${originalOperationId}By${pathSuffix}`;

      console.log(
        `[Transformer] 重命名重复 operationId: ${originalOperationId} -> ${uniqueOperationId} (${method.toUpperCase()} ${path})`
      );
      operation.operationId = uniqueOperationId;
    });
  });

  return schema;
};
