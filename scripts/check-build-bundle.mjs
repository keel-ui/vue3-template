import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { checkPageBudget } from './check-page-budget.mjs';

/** 读取静态路由声明中的默认页面。复杂动态路由通过 DEFAULT_ROUTE_ENTRY 显式提供应用内源码路径。 */
export function resolvePageRoute(source, path, explicitEntry) {
  const routes = new Map();
  const visit = node => {
    if (ts.isObjectLiteralExpression(node)) {
      const property = name =>
        node.properties.find(item => ts.isPropertyAssignment(item) && item.name.text === name)?.initializer;
      const route = property('path');
      if (route && ts.isStringLiteralLike(route)) {
        const redirect = property('redirect');
        const component = property('component');
        const call = component && ts.isArrowFunction(component) && component.body;
        const target =
          call &&
          ts.isCallExpression(call) &&
          call.expression.kind === ts.SyntaxKind.ImportKeyword &&
          call.arguments[0];
        routes.set(route.text, {
          redirect: redirect && ts.isStringLiteralLike(redirect) ? redirect.text : undefined,
          entry: target && ts.isStringLiteralLike(target) ? target.text : undefined,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  const file = ts.createSourceFile('src/router/index.ts', source, ts.ScriptTarget.Latest);
  visit(file);
  const route = path || routes.get('/')?.redirect || '/';
  const entry = explicitEntry || routes.get(route)?.entry;
  assert.ok(entry, `未解析到默认路由 ${route} 的动态入口，请设置 DEFAULT_ROUTE_ENTRY`);
  const fileName = entry.startsWith('.')
    ? posix.join('src/router', entry)
    : entry.replace(/^@\//, 'src/').replace(/^@views\//, 'src/views/');
  return { path: route, entry: fileName };
}

/** 只取资源预算需要的入口。 */
export function resolveRouteEntry(source, path) {
  return resolvePageRoute(source, path).entry;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory = 'dist', ...args] = process.argv.slice(2);
  const root = resolve(directory);
  const router = 'src/router/index.ts';
  const page =
    process.env.DEFAULT_ROUTE_ENTRY ||
    resolveRouteEntry(
      await readFile(resolve(import.meta.dirname, '../packages', router), 'utf8'),
      args.find(arg => !arg.startsWith('--')) || process.env.DEFAULT_ROUTE_PATH
    );
  const entries = ['src/App.vue', router, page];
  if (args.includes('--standalone')) entries.push('src/layout/MainLayout.vue');
  await checkPageBudget({
    root,
    entries,
    budget: Number(args.find(value => value.startsWith('--max-bytes='))?.slice(12) ?? 4000000),
    release: true,
  });
}
