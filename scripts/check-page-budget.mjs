import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/** 从 HTML 入口和显式选择的页面向下遍历静态依赖，保留其余动态边界。 */
export function collectAssets(manifest, sources, entries, chunks = []) {
  const assets = new Set(['index.html']);
  const visited = new Set();
  const visit = key => {
    if (visited.has(key)) return;
    const chunk = manifest[key];
    assert.ok(chunk?.file, `manifest 中不存在入口 ${key}`);
    visited.add(key);
    assets.add(chunk.file);
    [...(chunk.css ?? []), ...(chunk.assets ?? [])].forEach(file => assets.add(file));
    (chunk.imports ?? []).forEach(visit);
  };
  const rows = Object.entries(manifest);
  assert.ok(
    rows.some(([, value]) => value.isEntry),
    'manifest 缺少应用入口'
  );
  for (const [key, value] of rows) if (value.isEntry) visit(key);

  for (const entry of entries) {
    if (manifest[entry]) {
      visit(entry);
      continue;
    }
    assert.ok(sources[entry]?.length, `manifest 和源码归属记录中不存在入口 ${entry}`);
    for (const file of sources[entry]) {
      const matches = rows.filter(([, chunk]) => chunk.file === file);
      assert.ok(matches.length, `源码 ${entry} 的产物 ${file} 未包含在 manifest 中`);
      matches.forEach(([key]) => visit(key));
    }
  }
  for (const name of chunks) {
    const matches = rows.filter(([, value]) => value.name === name && /\.m?js$/.test(value.file));
    assert.equal(matches.length, 1, `启动 chunk ${name} 必须唯一`);
    visit(matches[0][0]);
  }
  return assets;
}

/** HTML 直接引入的 public 脚本与样式不在 manifest 内，跳过远程 URL 和部署前缀。 */
async function collectPublicAssets(root, assets) {
  const html = await readFile(join(root, 'index.html'), 'utf8');
  for (const match of html.matchAll(/<(?:link|script)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)) {
    if (/^(?:[a-z]+:|\/\/)/i.test(match[1])) continue;
    const parts = match[1].split(/[?#]/)[0].split('/').filter(Boolean);
    if (parts.includes('..')) continue;
    for (let index = 0; index < parts.length; index++) {
      const file = parts.slice(index).join('/');
      try {
        if ((await stat(join(root, file))).isFile()) {
          assets.add(file);
          break;
        }
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      }
    }
  }
}

/** 仅对清单中实际出现在首屏的 JS 检查运行时，public 静态文件不属于打包模块。 */
function checkEngines(assets, manifest, engines) {
  for (const { file } of Object.values(manifest)) {
    if (!assets.has(file) || !/\.m?js$/.test(file)) continue;
    assert.ok(Array.isArray(engines[file]), `缺少模块归属记录 ${file}`);
    assert.equal(engines[file].length, 0, `首屏包含重型运行时 ${engines[file].join(', ')} (${file})`);
  }
}

/** 发布时校验双预压缩产物，单独分析页面时也支持尚未压缩的构建目录。 */
async function measureAsset(root, file, release) {
  const data = await readFile(join(root, file));
  const compressible = /\.(?:html|js|mjs|css|svg|json|txt|wasm|xml)$/.test(file);
  if (release && compressible && data.length >= 1024) {
    const [gzip, brotli] = await Promise.all(['gz', 'br'].map(ext => stat(join(root, `${file}.${ext}`))));
    assert.ok(gzip.size && brotli.size, `预压缩文件为空 ${file}`);
    return { file, raw: data.length, gzip: gzip.size, brotli: brotli.size };
  }
  return {
    file,
    raw: data.length,
    gzip: compressible ? gzipSync(data, { level: 9 }).length : data.length,
    brotli: compressible
      ? brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length
      : data.length,
  };
}

/** 统计首屏的去重资源量，产物本地压缩大小仅用于对比，不代表实际浏览器传输量。 */
export async function checkPageBudget({ root, entries, chunks = [], budget, release = false }) {
  const readJson = async file => JSON.parse(await readFile(join(root, file), 'utf8'));
  const manifest = await readJson('.vite/manifest.json');
  const graph = await readJson('.vite/module-graph.json').catch(error => {
    if (release || error.code !== 'ENOENT') throw error;
    return { sources: {} };
  });
  if (release) {
    assert.ok(graph.engines && graph.sources, '缺少构建模块图');
    assert.ok(manifest['index.html']?.isEntry && /\.m?js$/.test(manifest['index.html'].file), '缺少 HTML 启动模块');
  }
  const assets = collectAssets(manifest, graph.sources, entries, chunks);
  await collectPublicAssets(root, assets);
  if (release) checkEngines(assets, manifest, graph.engines);
  const rows = await Promise.all([...assets].map(file => measureAsset(root, file, release)));
  const totals = rows.reduce(
    (sum, row) => ({ raw: sum.raw + row.raw, gzip: sum.gzip + row.gzip, brotli: sum.brotli + row.brotli }),
    { raw: 0, gzip: 0, brotli: 0 }
  );
  const report = { entries, chunks, totals, assets: rows.sort((a, b) => b.raw - a.raw) };
  await writeFile(join(root, 'page-budget.json'), JSON.stringify(report, null, 2));
  console.log(
    `[page-budget] ${entries.join(' + ')}: ${totals.raw} bytes raw / ${totals.gzip} gzip / ${totals.brotli} Brotli (${rows.length} files)`
  );
  assert.ok(totals.raw <= budget, `页面原始资源 ${totals.raw} bytes 超过预算 ${budget} bytes`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory = 'dist', ...args] = process.argv.slice(2);
  await checkPageBudget({
    root: resolve(directory),
    entries: args.filter(value => value.startsWith('--entry=')).map(value => value.slice(8)),
    chunks: args.filter(value => value.startsWith('--chunk=')).map(value => value.slice(8)),
    budget: Number(args.find(value => value.startsWith('--max-bytes='))?.slice(12) ?? Infinity),
  });
}
