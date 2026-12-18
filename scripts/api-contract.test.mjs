import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { cleanupOrvalSchemas } from '@keel-ui/orval-config/cleanup';
import { keelOpenApiTransformer } from '@keel-ui/orval-config/transformer';
import ts from 'typescript';

const repo = resolve(import.meta.dirname, '..');
const requireApp = createRequire(join(repo, 'packages/package.json'));
const { createServer } = requireApp('vite');
const id = '9223372036854775807';

// 新项目会移除创建脚本，仅模板仓注册下载回归。
const scaffold = join(repo, 'scripts/create-microapp.mjs');
if (existsSync(scaffold)) {
  const contract = `{"openapi":"3.1.0", "paths":{}, "x-example-id":${id}}\n`;
  for (const [name, status, body, error] of [
    ['HTTP 失败时不生成项目', 503, contract, /HTTP 503/],
    ['非 JSON 响应时不生成项目', 200, '<html>login</html>', /有效 JSON/],
    ['缺少 paths 时不生成项目', 200, '{"openapi":"3.1.0"}', /paths/],
    ['完整保留原始字节与长整型示例', 200, contract],
  ]) {
    test(`脚手架下载 OpenAPI，${name}`, async t => {
      const root = await mkdtemp(join(tmpdir(), 'keel-scaffold-'));
      t.after(() => rm(root, { recursive: true, force: true }));
      // 仅复制脚本和示例契约，避免将本机配置或凭据写入测试项目。
      const template = join(root, 'template');
      const script = join(template, 'scripts/create-microapp.mjs');
      await mkdir(dirname(script), { recursive: true });
      await copyFile(scaffold, script);
      await mkdir(join(template, 'openapi'));
      await writeFile(join(template, 'openapi/openapi.json'), '{}');

      const server = createHttpServer((_, res) => res.writeHead(status).end(body));
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      t.after(() => server[Symbol.asyncDispose]());
      const url = `http://127.0.0.1:${server.address().port}/openapi.json`;
      const args = [script, '--name', 'orders', '--target-dir', root, '--openapi-url', url, '--skip-skills'];
      const run = promisify(execFile)(process.execPath, args, { cwd: template, timeout: 10000 });
      const project = join(root, 'orders');
      if (error) {
        await assert.rejects(run, { code: 1, stderr: error });
        assert.equal(existsSync(project), false);
        return;
      }
      await run;
      assert.deepEqual(await readFile(join(project, 'openapi/openapi.json')), Buffer.from(body));
      assert.equal(existsSync(join(project, 'scripts/create-microapp.mjs')), false);
    });
  }
}

const pathId = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
const json = { 'application/json': { schema: { $ref: '#/components/schemas/Ticket' } } };
const ok = { 200: { description: 'OK', content: json } };
const fixture = {
  openapi: '3.1.0',
  info: { title: 'Contract', version: '1' },
  paths: {
    '/tickets/{id}': {
      get: { operationId: 'readTicket', parameters: [pathId], responses: ok },
    },
    '/tickets': {
      post: { operationId: 'saveTicket', requestBody: { required: true, content: json }, responses: ok },
    },
    // 路径刻意避开 mutator 的 download/export 兼容逻辑，确保 responseType 由生成器写入。
    '/files/{id}': {
      get: {
        operationId: 'readAttachment',
        parameters: [pathId],
        responses: {
          200: {
            description: 'File',
            content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
          },
        },
      },
    },
  },
  components: {
    schemas: { Ticket: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } },
  },
};

/** 临时工作区复用模板的配置、转换器、出口和拦截器，不读取或覆盖业务 OpenAPI 与生成目录。 */
async function generate(root, spec = fixture) {
  for (const file of ['orval.config.ts', 'packages/src/api/index.ts', 'packages/src/api/mutator.ts']) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await copyFile(join(repo, file), join(root, file));
  }
  for (const path of ['node_modules', 'packages/node_modules']) {
    await symlink(join(repo, path), join(root, path), 'junction');
  }
  await mkdir(join(root, 'openapi'));
  await writeFile(join(root, 'openapi/openapi.json'), JSON.stringify(spec));
  execFileSync(process.execPath, [fileURLToPath(import.meta.resolve('orval/bin/orval'))], { cwd: root });
  cleanupOrvalSchemas(undefined, { cwd: root });
  // 隔离浏览器 UI、登录及语言上下文，使用真实 Axios 和 json-bigint。
  await writeFile(
    join(root, 'packages/src/api/errorHandler.ts'),
    `
    export const handleBusinessError = (message: string) => { throw new Error('意外全局提示 ' + message); };
  `
  );
  await writeFile(
    join(root, 'packages/src/context.ts'),
    `
    export { default as axios } from 'axios';
    export const t = (key: string) => key;
    export const getLocaleHeaders = () => ({ Locale: 'zh-CN' });
    export const getAuthMode = (): string => 'local_token';
    export const getAccessToken = () => null;
    export const handleErrorResponse = (error: unknown) => Promise.reject(error);
  `
  );
}

async function checkTypes(root) {
  const entry = join(root, 'packages/src/consumer.ts');
  await writeFile(
    entry,
    `
    import { readTicket, saveTicket, readAttachment, getApiApi } from './api';
    import { handleBlobResponse } from '@keel-ui/utils';
    async function consume(id: string) {
      const ticket = await readTicket(id);
      const saved = await saveTicket(ticket, { signal: new AbortController().signal, skipBusinessError: true });
      const key: string = saved.id;
      const file = await getApiApi().readAttachment(key);
      const blob: Blob = file.data;
      file.headers.get('content-disposition');
      handleBlobResponse(blob, file.headers);
      // @ts-expect-error 业务长 ID 必须是字符串。
      await readAttachment(123);
    }
  `
  );
  const program = ts.createProgram([entry], {
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    paths: { '@/*': [join(root, 'packages/src/context.ts')] },
    types: ['node'],
    typeRoots: [join(root, 'node_modules/@types')],
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(
    diagnostics.length,
    0,
    ts.formatDiagnostics(diagnostics, {
      getCurrentDirectory: () => root,
      getCanonicalFileName: name => name,
      getNewLine: () => '\n',
    })
  );
}

test('Orval 生成客户端与实际 customInstance 的消费契约', async t => {
  const root = await mkdtemp(join(tmpdir(), 'keel-api-'));
  try {
    await generate(root);
    await t.test('生成签名支持字符串 ID、请求选项与下载工具', () => checkTypes(root));
    const server = await createServer({
      root: join(root, 'packages'),
      configFile: false,
      cacheDir: join(root, 'vite-cache'),
      optimizeDeps: { noDiscovery: true },
      envDir: false,
      appType: 'custom',
      server: { middlewareMode: true, hmr: false, watch: null },
      resolve: { alias: [{ find: /^@\/.+$/, replacement: join(root, 'packages/src/context.ts') }] },
    });
    try {
      // 在创建真实实例前关闭默认网络，防止生成器丢失选项时请求意外外发。
      const { axios } = await server.ssrLoadModule('/src/context.ts');
      const fallback = axios.defaults.adapter;
      t.after(() => {
        axios.defaults.adapter = fallback;
      });
      axios.defaults.adapter = () => assert.fail('没有传递内存适配器');
      const api = await server.ssrLoadModule('/src/api/index.ts');
      await t.test('具名导出与兼容工厂始终引用同一组方法', () => {
        const names = ['readAttachment', 'readTicket', 'saveTicket'];
        assert.deepEqual(Object.keys(api.getApiApi()).sort(), names);
        for (const name of names) {
          assert.equal(typeof api[name], 'function');
          assert.equal(api.getApiApi()[name], api[name]);
          assert.equal(api.getApiApi()[name], api.getApiApi()[name]);
        }
      });

      // 只有内存适配器提供数据，不调用任何业务服务。
      const response = (config, data, headers = { 'content-type': 'application/json' }) => ({
        config,
        data,
        headers,
        status: 200,
        statusText: 'OK',
      });
      await t.test('长 ID 在 URL、JSON 响应和请求体中保持精度，最后一参透传请求选项', async () => {
        const ticket = await api.readTicket(id, {
          adapter: async config => {
            assert.equal(config.url, '/tickets/' + id);
            assert.equal(config.method, 'get');
            return response(config, '{"id":' + id + '}');
          },
        });
        assert.deepEqual(ticket, { id });
        const { signal } = new AbortController();
        const saved = await api.saveTicket(ticket, {
          signal,
          headers: { 'X-Trace': 'contract' },
          adapter: async config => {
            assert.equal(config.url, '/tickets');
            assert.equal(config.method, 'post');
            assert.equal(config.signal, signal);
            assert.equal(config.headers.get('Content-Type'), 'application/json');
            assert.equal(config.headers.get('X-Trace'), 'contract');
            assert.equal(config.headers.get('Locale'), 'zh-CN');
            assert.deepEqual(JSON.parse(config.data), { id });
            return response(config, config.data);
          },
        });
        assert.deepEqual(saved, ticket);
      });
      await t.test('跳过业务提示仍拒绝失败响应', async () => {
        await assert.rejects(
          api.readTicket(id, {
            skipBusinessError: true,
            adapter: async config => response(config, '{"success":false,"message":"业务失败"}'),
          }),
          { message: '业务失败' }
        );
      });
      await t.test('二进制响应启用 blob 并保留文件及响应头', async () => {
        const data = new Blob(['contract']);
        const filename = 'attachment; filename="contract.txt"';
        const file = await api.readAttachment(id, {
          adapter: async config => {
            assert.equal(config.responseType, 'blob');
            assert.equal(config.url, '/files/' + id);
            return response(config, data, { 'content-disposition': filename });
          },
        });
        assert.equal(file.data, data);
        assert.equal(file.headers.get('Content-Disposition'), filename);
      });
    } finally {
      await server.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('api-transformer 兼容后端插件缺失路径参数、重复参数与 path 级 $ref 参数', async t => {
  const transform = keelOpenApiTransformer;
  const defectiveSpec = {
    openapi: '3.0.1',
    info: { title: 'Defective', version: '1' },
    paths: {
      '/transfer-sources/{sourceId}/upload': {
        post: {
          operationId: 'uploadSourceFiles',
          parameters: [],
          requestBody: {
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  properties: {
                    sourceId: { type: 'string', description: '来源主键' },
                    file: { type: 'string', format: 'binary' },
                  },
                },
              },
            },
          },
          responses: ok,
        },
      },
      '/tasks/{taskCode}/items/{itemId}': {
        parameters: [{ $ref: '#/components/parameters/TaskCodeParam' }],
        get: {
          operationId: 'readTaskItem',
          parameters: [
            { name: 'itemId', in: 'path', schema: { type: 'string' } },
            { name: 'verbose', in: 'query', schema: { type: 'boolean' } },
            { name: 'verbose', in: 'query', schema: { type: 'boolean' } },
          ],
          responses: ok,
        },
      },
      '/items/page': {
        get: {
          operationId: 'page',
          responses: {
            200: {
              description: 'OK',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/PageResult' } } },
            },
          },
        },
      },
    },
    components: {
      parameters: {
        TaskCodeParam: {
          name: 'taskCode',
          in: 'path',
          required: true,
          schema: { type: 'string' },
        },
      },
      schemas: {
        ...fixture.components.schemas,
        PageResult: { type: 'object', properties: { total: { type: 'number' } } },
      },
    },
  };

  await t.test('直接转换结果正确补全路径参数、强制 required 并去重', () => {
    const transformed = transform(structuredClone(defectiveSpec));
    const uploadParams = transformed.paths['/transfer-sources/{sourceId}/upload'].post.parameters;
    assert.deepEqual(uploadParams, [
      {
        name: 'sourceId',
        in: 'path',
        required: true,
        schema: { type: 'string' },
        description: '来源主键',
      },
    ]);

    const taskPathItem = transformed.paths['/tasks/{taskCode}/items/{itemId}'];
    assert.equal(taskPathItem.parameters.length, 1);
    const readParams = taskPathItem.get.parameters;
    assert.deepEqual(readParams, [
      { name: 'itemId', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'verbose', in: 'query', schema: { type: 'boolean' } },
    ]);
  });

  await t.test('经 Orval 8 校验并生成无类型冲突的客户端代码', async () => {
    const root = await mkdtemp(join(tmpdir(), 'keel-api-defect-'));
    try {
      await generate(root, defectiveSpec);
      const generatedPath = join(root, 'packages/src/api/generated/quality/index.ts');
      const generated = await readFile(generatedPath, 'utf8');
      assert.match(generated, /export const uploadSourceFiles = \(\s*sourceId:\s*string/);
      assert.match(generated, /export const readTaskItem = \(\s*taskCode:\s*string,\s*itemId:\s*string/);
      assert.match(generated, /export type PageResultReturn = NonNullable<Awaited<ReturnType<typeof page>>>;?/);
      const program = ts.createProgram([generatedPath], {
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        paths: { '@/*': [join(root, 'packages/src/context.ts')] },
        types: ['node'],
        typeRoots: [join(root, 'node_modules/@types')],
      });
      const diagnostics = ts.getPreEmitDiagnostics(program);
      assert.equal(
        diagnostics.length,
        0,
        ts.formatDiagnostics(diagnostics, {
          getCurrentDirectory: () => root,
          getCanonicalFileName: name => name,
          getNewLine: () => '\n',
        })
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

test('401 按宿主、独立部署与本地前缀跳转，连续请求只跳转一次', async () => {
  const { build } = requireApp('vite');
  const { runInNewContext } = await import('node:vm');
  for (const mode of ['production.standalone', 'development']) {
    const result = await build({
      root: join(repo, 'packages'),
      configFile: false,
      mode,
      envFile: false,
      define: {
        'import.meta.env.VITE_STANDALONE_DEPLOY': JSON.stringify(String(mode === 'production.standalone')),
        'import.meta.env.VITE_ACTIVE_RULE': JSON.stringify('/subApp/example/'),
      },
      logLevel: 'error',
      plugins: [{
        name: 'isolate-login-effects',
        enforce: 'pre',
        resolveId(id) {
          if (['@/locales', './message', '@keel-ui/utils'].includes(id)) return '\0effects';
        },
        load(id) {
          if (id === '\0effects') return 'export const t=k=>k,customMessage={error(){}},clearAuthInfo=()=>{}';
        },
      }],
      build: { write: false, target: 'chrome90', lib: { entry: join(repo,'packages/src/utils/errorHandler.ts'), name: 'handler', formats: ['iife'] } },
    });
    for (const embedded of [false, true]) {
      const paths = [];
      const window = { __POWERED_BY_QIANKUN__: embedded, location: { pathname: '/table', hash: '', assign: value => paths.push(value) } };
      const ctx = { window, setTimeout: fn => fn() };
      runInNewContext(result[0].output[0].code, ctx);
      ctx.handler.handleHttpError(401);
      ctx.handler.handleHttpError(401);
      assert.deepEqual(paths, [embedded || mode === 'production.standalone' ? '/login' : '/subApp/example/login']);
    }
  }
});
