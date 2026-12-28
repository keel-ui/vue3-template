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

test('同模块重挂后，旧挂载周期发起的迟到请求失败不向新实例投递错误提示，且 Promise 拒绝照常传播给调用方', async () => {
  const server = await createServer({
    root: join(repo, 'packages'),
    configFile: false,
    cacheDir: join(tmpdir(), 'keel-api-scope-cache'),
    optimizeDeps: { noDiscovery: true },
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    resolve: {
      alias: [{ find: '@', replacement: join(repo, 'packages/src') }],
    },
    ssr: {
      noExternal: ['@keel-ui/components', '@keel-ui/utils'],
    },
    plugins: [
      {
        name: 'mock-feedback-runtime',
        enforce: 'pre',
        resolveId(id) {
          if (['@keel-ui/components', '@/locales', '@/locales/protocol', '@/utils/auth', '@keel-ui/utils', './i18n'].includes(id)) {
            return `\0mock:${id}`;
          }
          if (id.endsWith('/src/locales') || id.endsWith('/src/locales/index.ts')) {
            return '\0mock:@/locales';
          }
          if (id.endsWith('/src/locales/protocol') || id.endsWith('/src/locales/protocol.ts')) {
            return '\0mock:@/locales/protocol';
          }
        },
        load(id) {
          if (id === '\0mock:@keel-ui/components') return 'export const useKeelFeedback = () => null;';
          if (id === '\0mock:@/locales') return 'export const t = (k) => k;';
          if (id === '\0mock:@/locales/protocol') return 'export const getLocaleHeaders = () => ({ Locale: "zh-CN" });';
          if (id === '\0mock:@/utils/auth') return 'export const getAuthMode = () => "local_token"; export const getAccessToken = () => null;';
          if (id === '\0mock:@keel-ui/utils') {
            return 'export const clearAuthInfo = () => { globalThis.__mockAuthClears = (globalThis.__mockAuthClears || 0) + 1; };';
          }
          if (id === '\0mock:./i18n') return 'export {};';
        },
      },
    ],
  });
  try {
    const messageMod = await server.ssrLoadModule('/src/utils/message.ts');
    const mutatorMod = await server.ssrLoadModule('/src/api/mutator.ts');

    const makeBridge = () => {
      let disposed = false;
      let active = true;
      let activeCycle = 0;
      const shown = [];
      return {
        shown,
        bridge: {
          instanceId: Math.random().toString(36).slice(2),
          message: { open: cfg => shown.push(cfg.content) },
          modal: {
            confirm: () => ({
              destroy: () => undefined,
              update: () => undefined,
              then: fn => Promise.resolve(false).then(fn),
            }),
          },
          Holder: {},
          setActive(next) {
            if (active === next) return;
            active = next;
            activeCycle += 1;
          },
          isActive: () => active && !disposed,
          getActiveCycle: () => activeCycle,
          destroyAll: () => undefined,
          dispose() {
            disposed = true;
            active = false;
            activeCycle += 1;
          },
          isDisposed: () => disposed,
        },
      };
    };

    // 首个单实例挂载（generation === 1，从未重挂或并发）时，无归属请求仍正常回落到唯一存活实例
    const instA = makeBridge();
    const unregisterA = messageMod.registerFeedbackBridge(instA.bridge);
    await assert.rejects(
      mutatorMod.customInstance({
        url: '/orders/first-gen-unowned-fail',
        method: 'GET',
        adapter: async config => ({
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: false, message: 'first-gen failed' },
        }),
      }),
      /first-gen failed/
    );
    assert.deepEqual(instA.shown, ['first-gen failed']);
    instA.shown.length = 0;

    let resolveAdapter;
    let capturedConfig;
    let markAdapterStarted;
    const adapterStarted = new Promise(resolve => {
      markAdapterStarted = resolve;
    });
    const inflightRequest = mutatorMod.customInstance({
      url: '/orders/late-fail',
      method: 'GET',
      adapter: config => {
        capturedConfig = config;
        return new Promise(resolve => {
          resolveAdapter = resolve;
          markAdapterStarted();
        });
      },
    });
    await adapterStarted;

    // 列表和详情共用一次任务的取消信号。请求发出后立即离开 DOM 事件栈，再等列表返回。
    const startList = (bridge, signal) => {
      const key = Symbol.for('keel.feedback.activeEventStack');
      const previous = globalThis[key];
      globalThis[key] = [{ bridge, event: { eventPhase: 2 } }];
      try {
        return mutatorMod.customInstance(
          { url: '/orders', method: 'POST' },
          { signal, adapter: async config => ({ config, status: 200, data: { data: [{ id }] } }) }
        );
      } finally {
        if (previous === undefined) delete globalThis[key];
        else globalThis[key] = previous;
      }
    };
    const failDetail = (signal, reason, request = mutatorMod.customInstance) =>
      request(
        { url: '/orders/' + id, method: 'GET' },
        { signal, adapter: async config => ({ config, status: 200, data: { success: false, message: reason } }) }
      );
    const formerCycle = new AbortController();
    const listA = startList(instA.bridge, formerCycle.signal);
    instA.bridge.setActive(false);
    instA.bridge.setActive(true);
    await listA;
    await assert.rejects(failDetail(formerCycle.signal, 'late cycle'), /late cycle/);
    await assert.rejects(failDetail(undefined, 'late unowned'), /late unowned/);
    assert.deepEqual(instA.shown, [], '首个实例失活再激活后，不承接旧周期或无归属请求');

    const currentCycle = new AbortController();
    await startList(instA.bridge, currentCycle.signal);
    await assert.rejects(failDetail(currentCycle.signal, 'fresh cycle'), /fresh cycle/);
    assert.deepEqual(instA.shown, ['fresh cycle']);
    instA.shown.length = 0;

    // 实例 A 卸载并由同模块重新挂载实例 B（顺序重挂：A 与 B 从未同时并存）
    unregisterA();
    instA.bridge.dispose();

    const instB = makeBridge();
    const unregisterB = messageMod.registerFeedbackBridge(instB.bridge);

    // 旧请求在 B 挂载后返回业务失败
    resolveAdapter({
      status: 200,
      statusText: 'OK',
      headers: {},
      config: capturedConfig,
      data: { success: false, message: 'old request failed' },
    });

    // 调用方必须仍收到 rejected Error，同时新实例 B 零提示串扰
    await assert.rejects(inflightRequest, /old request failed/);
    assert.deepEqual(instA.shown, []);
    assert.deepEqual(instB.shown, []);

    const currentTask = new AbortController();
    const page = await startList(instB.bridge, currentTask.signal);
    assert.equal(page.data[0].id, id);
    await assert.rejects(failDetail(currentCycle.signal, 'late A detail'), /late A detail/);
    await assert.rejects(failDetail(currentTask.signal, 'B detail'), /B detail/);
    assert.deepEqual(instB.shown, ['B detail'], '重挂后有效的跨请求任务仍向 B 反馈');
    instB.shown.length = 0;
    currentTask.abort();
    await assert.rejects(failDetail(currentTask.signal, 'cancelled'), { code: 'ERR_CANCELED' });
    assert.deepEqual(instB.shown, []);

    // 第五轮 P1-1（顺序重挂）：A 卸载后才挂载 B，A 等待中的回调恢复后发送无归属业务错误或 401 请求，
    // 捕获桥必须为 null，B 零错误提示、零认证清理、零跳转登录；调用方仍收到 rejected Promise。
    const origWindow = globalThis.window;
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const loginRedirects = [];
    globalThis.__mockAuthClears = 0;
    globalThis.window = {
      __POWERED_BY_QIANKUN__: true,
      location: {
        pathname: '/table',
        hash: '',
        assign: target => loginRedirects.push(target),
      },
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: true },
    });
    try {
      let capturedSeqBridge = 'unset';
      await assert.rejects(
        mutatorMod.customInstance({
          url: '/orders/sequential-a-late-biz',
          method: 'POST',
          adapter: async config => {
            capturedSeqBridge = config.__feedbackScope?.bridge ?? null;
            return {
              status: 200,
              statusText: 'OK',
              headers: {},
              config,
              data: { success: false, message: 'sequential-a biz error' },
            };
          },
        }),
        /sequential-a biz error/
      );
      assert.equal(capturedSeqBridge, null, '顺序重挂后无归属延迟请求不得回落至新实例 B');
      assert.deepEqual(instB.shown, []);

      let capturedSeq401Bridge = 'unset';
      await assert.rejects(
        mutatorMod.customInstance({
          url: '/orders/sequential-a-late-401',
          method: 'GET',
          adapter: async config => {
            capturedSeq401Bridge = config.__feedbackScope?.bridge ?? null;
            const err = Object.assign(new Error('Request failed with status code 401'), {
              config,
              response: {
                status: 401,
                statusText: 'Unauthorized',
                headers: {},
                config,
                data: { message: 'sequential-a unauthorized' },
              },
            });
            throw err;
          },
        }),
        /401/
      );
      assert.equal(capturedSeq401Bridge, null, '顺序重挂后旧回调发起的 401 请求不得回落至新实例 B');
      assert.deepEqual(instB.shown, [], '顺序重挂后旧回调 401 不得向 B 弹出错误提示');
      assert.equal(globalThis.__mockAuthClears, 0, '顺序重挂后旧回调 401 不得清理认证状态');
      await new Promise(resolve => setTimeout(resolve, 600));
      assert.deepEqual(loginRedirects, [], '顺序重挂后旧回调 401 不得触发 B 跳转登录');

      // 顺序重挂后，实例 B 自身通过事件栈或显式作用域发起的业务错误与 401 请求均正常展示并触发登录跳转
      const activeEventStackKeyForSeq = Symbol.for('keel.feedback.activeEventStack');
      globalThis[activeEventStackKeyForSeq] = [{ bridge: instB.bridge, event: { eventPhase: 2 } }];
      try {
        await assert.rejects(
          mutatorMod.customInstance({
            url: '/orders/current-fail',
            method: 'GET',
            adapter: async config => ({
              status: 200,
              statusText: 'OK',
              headers: {},
              config,
              data: { success: false, message: 'current request failed' },
            }),
          }),
          /current request failed/
        );
      } finally {
        globalThis[activeEventStackKeyForSeq] = [];
      }
      assert.deepEqual(instB.shown, ['current request failed']);

      const unauthorized = (signal, request = mutatorMod.customInstance) =>
        request({
          url: '/orders/current-b-401',
          method: 'GET',
          signal,
          adapter: async config => {
            throw Object.assign(new Error('Request failed with status code 401'), {
              config,
              response: { status: 401, config, data: { message: 'current-b unauthorized' } },
            });
          },
        });
      // client 持有可变的桥。仅切换激活周期而不卸载，旧任务也不得被新周期认领。
      const scopedB = mutatorMod.createScopedRequestClient(instB.bridge);
      const priorAuth = new AbortController();
      const priorDetail = new AbortController();
      await startList(instB.bridge, priorAuth.signal);
      await startList(instB.bridge, priorDetail.signal);
      instB.bridge.setActive(false);
      instB.bridge.setActive(true);
      await assert.rejects(unauthorized(priorAuth.signal, scopedB), /401/);
      await assert.rejects(failDetail(priorDetail.signal, 'late scoped detail', scopedB), /late scoped detail/);
      await assert.rejects(unauthorized(formerCycle.signal), /401/);
      assert.equal(globalThis.__mockAuthClears, 0);
      assert.deepEqual(instB.shown, ['current request failed']);
      await new Promise(resolve => setTimeout(resolve, 600));
      assert.deepEqual(loginRedirects, []);
      const authTask = new AbortController();
      await startList(instB.bridge, authTask.signal);
      await assert.rejects(unauthorized(authTask.signal), /401/);
      assert.deepEqual(instB.shown, ['current request failed', 'current-b unauthorized']);
      // 同窗口的显式 B 请求仍应去重。
      await assert.rejects(unauthorized(undefined, scopedB), /401/);
      assert.deepEqual(instB.shown, ['current request failed', 'current-b unauthorized']);
      assert.equal(globalThis.__mockAuthClears, 1, 'B 自身合法 401 必须清理认证状态');
      await new Promise(resolve => setTimeout(resolve, 600));
      assert.deepEqual(loginRedirects, ['/login'], 'B 自身合法 401 必须正常触发跳转登录');
    } finally {
      if (origWindow === undefined) delete globalThis.window;
      else globalThis.window = origWindow;
      if (origNavigator) Object.defineProperty(globalThis, 'navigator', origNavigator);
      else delete globalThis.navigator;
      delete globalThis.__mockAuthClears;
    }

    // 同一模块同时存活双实例 A2 / B（B 后挂载）：通过事件上下文栈或 scoped client 在 A2 发起请求，提示必须只落到 A2
    const instA2 = makeBridge();
    const unregisterA2 = messageMod.registerFeedbackBridge(instA2.bridge);
    const instB2 = makeBridge();
    const unregisterB2 = messageMod.registerFeedbackBridge(instB2.bridge);

    // 同时存活的两个实例各自完成任务。冲突的共享信号不可替其他实例认领无上下文请求。
    const signalA = new AbortController().signal;
    const signalB = new AbortController().signal;
    await Promise.all([startList(instA2.bridge, signalA), startList(instB2.bridge, signalB)]);
    await assert.rejects(failDetail(signalB, 'detail B2'), /detail B2/);
    await assert.rejects(failDetail(signalA, 'detail A2'), /detail A2/);
    await startList(instB2.bridge, signalA);
    await assert.rejects(failDetail(signalA, 'ambiguous'), /ambiguous/);
    assert.deepEqual(instA2.shown, ['detail A2']);
    assert.deepEqual(instB2.shown, ['detail B2']);
    instA2.shown.length = instB2.shown.length = 0;

    const activeEventStackKey = Symbol.for('keel.feedback.activeEventStack');
    globalThis[activeEventStackKey] = [{ bridge: instA2.bridge, event: { eventPhase: 2 } }];
    let resolveDual;
    let dualConfig;
    let markDualStarted;
    const dualStarted = new Promise(resolve => {
      markDualStarted = resolve;
    });
    const dualPromise = mutatorMod.customInstance({
      url: '/orders/dual-a',
      method: 'GET',
      adapter: config => {
        dualConfig = config;
        return new Promise(resolve => {
          resolveDual = resolve;
          markDualStarted();
        });
      },
    });
    globalThis[activeEventStackKey] = [];
    await dualStarted;
    resolveDual({
      status: 200,
      statusText: 'OK',
      headers: {},
      config: dualConfig,
      data: { success: false, message: 'dual-a failed' },
    });
    await assert.rejects(dualPromise, /dual-a failed/);
    assert.deepEqual(instA2.shown, ['dual-a failed']);
    assert.deepEqual(instB2.shown, []);

    // createScopedRequestClient 跨异步微任务/定时器也能固定归属 A2
    const scopedA2 = mutatorMod.createScopedRequestClient(instA2.bridge);
    await assert.rejects(
      scopedA2({
        url: '/orders/scoped-a',
        method: 'GET',
        adapter: async config => ({
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: false, message: 'scoped-a failed' },
        }),
      }),
      /scoped-a failed/
    );
    assert.deepEqual(instA2.shown, ['dual-a failed', 'scoped-a failed']);
    assert.deepEqual(instB2.shown, []);

    // 失活 → 重新激活后，失活前发起的旧请求失败不再弹出错误
    let resolveDeact;
    let deactConfig;
    let markDeactStarted;
    const deactStarted = new Promise(resolve => {
      markDeactStarted = resolve;
    });
    const deactPromise = scopedA2({
      url: '/orders/before-deactivate',
      method: 'GET',
      adapter: config => {
        deactConfig = config;
        return new Promise(resolve => {
          resolveDeact = resolve;
          markDeactStarted();
        });
      },
    });
    await deactStarted;
    instA2.bridge.setActive(false);
    instA2.bridge.setActive(true);
    resolveDeact({
      status: 200,
      statusText: 'OK',
      headers: {},
      config: deactConfig,
      data: { success: false, message: 'stale-before-deactivate' },
    });
    await assert.rejects(deactPromise, /stale-before-deactivate/);
    assert.deepEqual(instA2.shown, ['dual-a failed', 'scoped-a failed']);

    // 显式 runWithFeedbackScope 传入已失活实例时必须静默丢弃，严禁回落至其他存活实例 B2
    instA2.bridge.setActive(false);
    await assert.rejects(
      messageMod.runWithFeedbackScope(instA2.bridge, () =>
        mutatorMod.customInstance({
          url: '/orders/bound-inactive-a',
          method: 'GET',
          adapter: async config => ({
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            data: { success: false, message: 'bound-inactive-a failed' },
          }),
        })
      ),
      /bound-inactive-a failed/
    );
    assert.deepEqual(instA2.shown, ['dual-a failed', 'scoped-a failed']);
    assert.deepEqual(instB2.shown, []);

    // 事件栈归属于已失活实例 A2 时同样静默丢弃，绝不串投至存活实例 B2
    globalThis[activeEventStackKey] = [{ bridge: instA2.bridge, event: { eventPhase: 2 } }];
    await assert.rejects(
      mutatorMod.customInstance({
        url: '/orders/event-inactive-a',
        method: 'GET',
        adapter: async config => ({
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: false, message: 'event-inactive-a failed' },
        }),
      }),
      /event-inactive-a failed/
    );
    globalThis[activeEventStackKey] = [];
    assert.deepEqual(instA2.shown, ['dual-a failed', 'scoped-a failed']);
    assert.deepEqual(instB2.shown, []);

    // 多实例并存（A2 与 B2 均存活）且完全缺失显式/事件归属时，严禁猜测栈尾实例 B2 造成串投
    instA2.bridge.setActive(true);
    await assert.rejects(
      mutatorMod.customInstance({
        url: '/orders/ambiguous-unowned',
        method: 'GET',
        adapter: async config => ({
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: false, message: 'ambiguous-unowned failed' },
        }),
      }),
      /ambiguous-unowned failed/
    );
    assert.deepEqual(instA2.shown, ['dual-a failed', 'scoped-a failed']);
    assert.deepEqual(instB2.shown, []);

    unregisterB2();
    instB2.bridge.dispose();
    unregisterA2();
    instA2.bridge.dispose();
    unregisterB();
    instB.bridge.dispose();

    // P1-01：双实例 A/B 并存（覆盖 ab 与 ba 两种挂载顺序），A 在等待前置异步任务期间卸载后才发起无归属请求，
    // 即使模块内仅剩 B 一个存活实例，也不得将 A 的迟到业务错误或 401 串投到 B；B 自身显式/事件绑定请求仍正常。
    for (const order of ['ab', 'ba']) {
      const pair = { a: makeBridge(), b: makeBridge() };
      const unregs = {};
      for (const id of order) {
        unregs[id] = messageMod.registerFeedbackBridge(pair[id].bridge);
      }

      // 在等待前置任务前冻结 A 的作用域（含 activeCycle），用于对照显式传递冻结作用域
      const frozenScopeA = messageMod.captureFeedbackScope(pair.a.bridge);
      const frozenScopeB = messageMod.captureFeedbackScope(pair.b.bridge);

      // A 卸载并注销，此时模块内仅剩 B 一个存活实例
      unregs.a();
      pair.a.bridge.dispose();

      // 1) A 等待恢复后发起无归属请求（业务失败与 401）：捕获桥必须为 null，B 零提示，Promise 正常拒绝
      let capturedUnownedBridge = 'unset';
      await assert.rejects(
        mutatorMod.customInstance({
          url: '/orders/delayed-after-unmount-a',
          method: 'POST',
          adapter: async config => {
            capturedUnownedBridge = config.__feedbackScope?.bridge ?? null;
            return {
              status: 200,
              statusText: 'OK',
              headers: {},
              config,
              data: { success: false, message: 'request-from-a' },
            };
          },
        }),
        /request-from-a/
      );
      assert.equal(capturedUnownedBridge, null, `order=${order}: A 卸载后无归属迟到请求不得回落到剩余实例 B`);
      assert.deepEqual(pair.b.shown, [], `order=${order}: B 不得收到 A 的迟到业务错误`);

      // 2) 通过 runWithFeedbackScope 传递前置捕获的冻结作用域：A 已失效静默丢弃，B 跨失活周期后也应失效丢弃
      await assert.rejects(
        messageMod.runWithFeedbackScope(frozenScopeA, () =>
          mutatorMod.customInstance({
            url: '/orders/delayed-frozen-a',
            method: 'POST',
            adapter: async config => ({
              status: 200,
              statusText: 'OK',
              headers: {},
              config,
              data: { success: false, message: 'frozen-a-error' },
            }),
          })
        ),
        /frozen-a-error/
      );
      assert.deepEqual(pair.b.shown, []);

      // B 经历失活再激活后，失活前冻结的 frozenScopeB 经 runWithFeedbackScope 传递仍应因 activeCycle 变化而被静默丢弃
      pair.b.bridge.setActive(false);
      pair.b.bridge.setActive(true);
      await assert.rejects(
        messageMod.runWithFeedbackScope(frozenScopeB, () =>
          mutatorMod.customInstance({
            url: '/orders/stale-cycle-b',
            method: 'POST',
            adapter: async config => ({
              status: 200,
              statusText: 'OK',
              headers: {},
              config,
              data: { success: false, message: 'stale-cycle-b-error' },
            }),
          })
        ),
        /stale-cycle-b-error/
      );
      assert.deepEqual(pair.b.shown, []);

      // 3) B 自身通过事件栈或显式作用域发起的请求依然正常在 B 上展示提示
      await assert.rejects(
        messageMod.runWithFeedbackScope(pair.b.bridge, () =>
          mutatorMod.customInstance({
            url: '/orders/own-b',
            method: 'POST',
            adapter: async config => ({
              status: 200,
              statusText: 'OK',
              headers: {},
              config,
              data: { success: false, message: 'own-b-error' },
            }),
          })
        ),
        /own-b-error/
      );
      assert.deepEqual(pair.b.shown, ['own-b-error']);

      unregs.b();
      pair.b.bridge.dispose();
    }
  } finally {
    await server.close();
  }
});

test('401 延迟跳转在发起实例卸载后必须自动取消，且窗口内另一存活实例触发 401 时必须正常提示并接力完成跳转', async () => {
  const { build } = requireApp('vite');
  const { runInNewContext } = await import('node:vm');
  const result = await build({
    root: join(repo, 'packages'),
    configFile: false,
    logLevel: 'error',
    mode: 'production.standalone',
    envFile: false,
    define: {
      'import.meta.env.VITE_STANDALONE_DEPLOY': JSON.stringify('true'),
      'import.meta.env.VITE_ACTIVE_RULE': JSON.stringify('/subApp/example/'),
    },
    build: {
      write: false,
      target: 'chrome90',
      lib: {
        entry: join(repo, 'packages/src/utils/errorHandler.ts'),
        formats: ['iife'],
        name: 'handler',
      },
    },
    plugins: [
      {
        name: 'mock-deps',
        enforce: 'pre',
        resolveId(id) {
          if (['@/locales', './message', '@keel-ui/utils'].includes(id)) return '\0effects';
        },
        load(id) {
          if (id === '\0effects') {
            return `
              export const t = k => k;
              export const customMessage = { error: (msg, scope) => globalThis.__toasts.push(String(scope?.bridge?.id || '') + ':' + msg) };
              export const clearAuthInfo = () => globalThis.__clears.push(1);
            `;
          }
        },
      },
    ],
  });

  // 1. 单实例 A 收到 401 后在 500ms 延迟触发前卸载：跳转必须被取消
  {
    const paths = [];
    const scheduled = [];
    const toasts = [];
    const clears = [];
    let alive = true;
    const window = {
      __POWERED_BY_QIANKUN__: false,
      location: { pathname: '/table', hash: '', assign: value => paths.push(value) },
    };
    const ctx = { window, setTimeout: fn => scheduled.push(fn), __toasts: toasts, __clears: clears };
    runInNewContext(result[0].output[0].code, ctx);
    ctx.handler.handleHttpError(401, 'A-401', { isAlive: () => alive, bridge: { id: 'a' }, activeCycle: 1 });
    alive = false;
    for (const fn of scheduled) fn();
    assert.deepEqual(paths, [], '发起实例已卸载时，延迟 401 跳转应被取消');
  }

  // 2. 交错竞态：A 收到 401 后失活/卸载，500ms 窗口内 B 也收到 401：B 必须弹出自己提示且完成唯一一次跳转
  {
    const paths = [];
    const scheduled = [];
    const toasts = [];
    const clears = [];
    let aliveA = true;
    const bridgeA = { id: 'a' };
    const bridgeB = { id: 'b' };
    const window = {
      __POWERED_BY_QIANKUN__: true,
      location: { pathname: '/table', hash: '', assign: value => paths.push(value) },
    };
    const ctx = { window, setTimeout: fn => scheduled.push(fn), __toasts: toasts, __clears: clears };
    runInNewContext(result[0].output[0].code, ctx);

    ctx.handler.handleHttpError(401, 'unauthorized-A', { isAlive: () => aliveA, bridge: bridgeA, activeCycle: 1 });
    aliveA = false;
    ctx.handler.handleHttpError(401, 'unauthorized-B', { isAlive: () => true, bridge: bridgeB, activeCycle: 1 });
    assert.equal(scheduled.length, 1, '同一延迟窗口内应复用单次定时器');
    for (const fn of scheduled) fn();
    assert.deepEqual(paths, ['/login'], 'A 失活后 B 在窗口内发起的 401 必须接力完成唯一一次跳转');
    assert.deepEqual(
      toasts,
      ['a:unauthorized-A', 'b:unauthorized-B'],
      'B 不应因过期实例 A 的防抖窗口而丢失 401 提示'
    );
    assert.equal(clears.length, 1, '同一 401 延迟窗口内不应重复清理认证状态');
  }
});
