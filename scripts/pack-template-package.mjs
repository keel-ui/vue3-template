#!/usr/bin/env node
/**
 * 将当前 vue3-template 打包为可发布至 npm / 内网私服或内置离线的 `@keel-ui/template-vue3` 模板包与 .tgz 归档。
 *
 * 特性：
 * - 零第三方依赖，纯 Node 内置模块生成标准 POSIX ustar + PAX gzip tarball（跨平台无外部 tar 依赖）；
 * - 将 `.gitignore` 映射为 `_keel_gitignore` 并记录在 `template-manifest.json`，彻底规避 `npm publish` 吞掉或改写 `.gitignore` 的隐患；
 * - 保留完整根目录 `pnpm-lock.yaml`、`.agents/skills/**` 与 `scripts/create-microapp.mjs`，供 `@keel-ui/create` 与雨燕平台免 Git 秒级消费。
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const PACKAGE_NAME = '@keel-ui/template-vue3';
const GITIGNORE_ARCHIVE_ALIAS = '_keel_gitignore';

/** 打包进模板骨架时排除的目录与文件（与脚手架运行时无关的本地缓存、构建产物与 IDE 软链目录）。 */
const EXCLUDED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.codegraph',
  'tmp',
  '.tmp',
]);

const EXCLUDED_REL_PREFIXES = [
  '.agent/skills',
  '.cursor/skills',
  '.claude/skills',
  '.trae/skills',
  'packages/node_modules',
  'packages/dist',
  'packages/mock',
  'specs/archive',
  'dist-template',
];

const EXCLUDED_FILES = new Set([
  '.DS_Store',
  '.env.local',
  'packages/.env.local',
  'packages/.env.development.local',
  'packages/.env.production.local',
  'packages/.env.production.standalone.local',
  'docs/architecture/historical-findings.md',
  'scripts/pack-template-package.mjs',
  '.github/workflows/release-template.yml',
]);

/** 解析命令行参数。 */
function parseArgs(argv) {
  const result = {
    outDir: path.join(REPO_ROOT, 'dist-template'),
    version: '',
    branch: '',
    commit: '',
    dryRun: false,
    stageOnly: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') result.dryRun = true;
    else if (arg === '--stage-only') result.stageOnly = true;
    else if (arg === '--out-dir' && argv[i + 1]) result.outDir = path.resolve(argv[++i]);
    else if (arg === '--version' && argv[i + 1]) result.version = String(argv[++i]).trim();
    else if (arg === '--branch' && argv[i + 1]) result.branch = String(argv[++i]).trim();
    else if (arg === '--commit' && argv[i + 1]) result.commit = String(argv[++i]).trim();
  }
  return result;
}

/** 读取当前仓库 Git 提交与分支元信息（非 Git 目录下返回空串）。 */
function readGitMeta() {
  const run = args => {
    try {
      return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return '';
    }
  };
  return {
    commit: run(['rev-parse', 'HEAD']),
    branch: run(['rev-parse', '--abbrev-ref', 'HEAD']),
  };
}

/** 判断相对路径是否应当排除。 */
function shouldExclude(relPosix) {
  if (!relPosix) return false;
  if (EXCLUDED_FILES.has(relPosix)) return true;
  if (relPosix.endsWith('.tgz')) return true;
  const parts = relPosix.split('/');
  if (parts.some(seg => EXCLUDED_DIRS.has(seg) || seg === '.DS_Store')) return true;
  return EXCLUDED_REL_PREFIXES.some(prefix => relPosix === prefix || relPosix.startsWith(`${prefix}/`));
}

/**
 * 递归收集待打包文件列表（对软链自动解析目标文件内容，避免跨平台打包丢失）。
 *
 * @param {string} absDir 当前目录
 * @param {string} relPrefix POSIX 相对前缀
 * @param {Array<{ archivePath: string, content: Buffer, mode: number }>} entries 收集结果
 */
async function collectTemplateFiles(absDir, relPrefix, entries) {
  const dirents = await fs.readdir(absDir, { withFileTypes: true });
  dirents.sort((a, b) => a.name.localeCompare(b.name));

  for (const dirent of dirents) {
    const relPosix = relPrefix ? `${relPrefix}/${dirent.name}` : dirent.name;
    if (shouldExclude(relPosix)) continue;

    const absPath = path.join(absDir, dirent.name);
    let stat;
    try {
      stat = await fs.stat(absPath);
    } catch {
      // 跳过悬空软链
      continue;
    }

    if (stat.isDirectory()) {
      await collectTemplateFiles(absPath, relPosix, entries);
      continue;
    }
    if (!stat.isFile()) continue;

    const mappedRel = dirent.name === '.gitignore'
      ? (relPrefix ? `${relPrefix}/${GITIGNORE_ARCHIVE_ALIAS}` : GITIGNORE_ARCHIVE_ALIAS)
      : relPosix;

    const content = await fs.readFile(absPath);
    const mode = (stat.mode & 0o111) !== 0 ? 0o755 : 0o644;
    entries.push({
      archivePath: `template/${mappedRel}`,
      content,
      mode,
    });
  }
}

/** 构造 POSIX PAX 扩展记录（处理超过 100 字节的长文件路径）。 */
function buildPaxPayload(records) {
  const parts = [];
  for (const [key, value] of Object.entries(records)) {
    const body = ` ${key}=${value}\n`;
    let len = Buffer.byteLength(body, 'utf8') + 1;
    while (String(len).length + Buffer.byteLength(body, 'utf8') !== len) {
      len = String(len).length + Buffer.byteLength(body, 'utf8');
    }
    parts.push(`${len}${body}`);
  }
  return Buffer.from(parts.join(''), 'utf8');
}

/** 构造单个 512 字节 POSIX ustar 头块。 */
function buildTarHeader({ name, size, mode, typeflag = '0', mtime = 0 }) {
  const header = Buffer.alloc(512, 0);
  const writeString = (str, offset, length) => {
    const buf = Buffer.from(str, 'utf8');
    buf.copy(header, offset, 0, Math.min(buf.length, length));
  };
  const writeOctal = (value, offset, length) => {
    const str = value.toString(8).padStart(length - 1, '0');
    writeString(`${str}\0`, offset, length);
  };

  writeString(name, 0, 100);
  writeOctal(mode, 100, 8);
  writeOctal(0, 108, 8);
  writeOctal(0, 116, 8);
  writeOctal(size, 124, 12);
  writeOctal(mtime, 136, 12);
  header.fill(0x20, 148, 156); // checksum 占位空格
  header[156] = typeflag.charCodeAt(0);
  writeString('ustar\0', 257, 6);
  writeString('00', 263, 2);

  let checksum = 0;
  for (let i = 0; i < 512; i += 1) {
    checksum += header[i];
  }
  const chkStr = checksum.toString(8).padStart(6, '0');
  writeString(`${chkStr}\0 `, 148, 8);
  return header;
}

/**
 * 将内存文件集合打包为标准 npm 格式（`package/` 根前缀）的 `.tgz` Buffer。
 *
 * @param {Array<{ path: string, content: Buffer, mode: number }>} files 文件列表
 * @returns {Buffer} gzip 压缩后的 tarball 二进制
 */
function createNpmTarball(files) {
  const chunks = [];
  const padTo512 = buf => {
    const remainder = buf.length % 512;
    return remainder === 0 ? buf : Buffer.concat([buf, Buffer.alloc(512 - remainder, 0)]);
  };

  for (const file of files) {
    const fullName = `package/${file.path}`;
    const nameBytes = Buffer.byteLength(fullName, 'utf8');
    if (nameBytes > 100) {
      const paxData = buildPaxPayload({ path: fullName });
      const paxName = `PaxHeader/${path.basename(fullName).slice(0, 80)}`;
      chunks.push(buildTarHeader({ name: paxName, size: paxData.length, mode: 0o644, typeflag: 'x' }));
      chunks.push(padTo512(paxData));
    }

    const safeShortName = nameBytes > 100 ? fullName.slice(0, 100) : fullName;
    chunks.push(buildTarHeader({ name: safeShortName, size: file.content.length, mode: file.mode, typeflag: '0' }));
    if (file.content.length > 0) {
      chunks.push(padTo512(file.content));
    }
  }

  // POSIX tar 末尾两个 512 字节全零块
  chunks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(chunks), { level: 9 });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rootPkg = JSON.parse(await fs.readFile(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const gitMeta = readGitMeta();

  const pkgVersion = args.version || rootPkg.version || '4.0.0';
  const commit = args.commit || gitMeta.commit || '';
  const branch = args.branch || gitMeta.branch || 'v4';

  const templateEntries = [];
  await collectTemplateFiles(REPO_ROOT, '', templateEntries);

  // 确保 specs/archive/.gitkeep 始终存在于模板骨架中，满足 pnpm check:agents
  const archiveKeepPath = 'template/specs/archive/.gitkeep';
  if (!templateEntries.some(item => item.archivePath === archiveKeepPath)) {
    templateEntries.push({
      archivePath: archiveKeepPath,
      content: Buffer.alloc(0),
      mode: 0o644,
    });
  }

  templateEntries.sort((a, b) => a.archivePath.localeCompare(b.archivePath));

  const templateManifest = {
    schemaVersion: 1,
    packageName: PACKAGE_NAME,
    uiGeneration: 'v4',
    templateVersion: pkgVersion,
    branch,
    commit,
    fileCount: templateEntries.length,
    renameMap: {
      [GITIGNORE_ARCHIVE_ALIAS]: '.gitignore',
    },
  };

  const npmPackageJson = {
    name: PACKAGE_NAME,
    version: pkgVersion,
    description: 'Keel UI v4 Vue 3 + TypeScript + Vite 8 + qiankun 官方微应用骨架模板包（供 @keel-ui/create 与自动化平台免 Git 消费）',
    license: 'MIT',
    keywords: ['keel-ui', 'vue3', 'template', 'microapp', 'qiankun', 'scaffold'],
    repository: {
      type: 'git',
      url: 'https://github.com/keel-ui/vue3-template.git',
    },
    homepage: 'https://github.com/keel-ui/vue3-template#readme',
    files: ['template/**', 'template-manifest.json', 'README.md'],
    publishConfig: {
      registry: 'https://registry.npmjs.org/',
      access: 'public',
    },
    keelTemplate: {
      uiGeneration: 'v4',
      branch,
      commit,
    },
  };

  const packageReadme = [
    `# ${PACKAGE_NAME}`,
    '',
    'Keel UI v4 官方 Vue 3 微应用骨架模板包，面向 `@keel-ui/create` CLI、企业内网镜像与自动化运维平台提供免 Git 的极速模板分发能力。',
    '',
    '## 使用方式',
    '',
    '请直接通过官方脚手架创建微应用，无需手动安装本包：',
    '',
    '```sh',
    'npx -y @keel-ui/create@latest my-app --name-zh "我的微应用"',
    '```',
    '',
  ].join('\n');

  const allFiles = [
    { path: 'package.json', content: Buffer.from(`${JSON.stringify(npmPackageJson, null, 2)}\n`, 'utf8'), mode: 0o644 },
    { path: 'README.md', content: Buffer.from(packageReadme, 'utf8'), mode: 0o644 },
    {
      path: 'template-manifest.json',
      content: Buffer.from(`${JSON.stringify(templateManifest, null, 2)}\n`, 'utf8'),
      mode: 0o644,
    },
    ...templateEntries.map(item => ({ path: item.archivePath, content: item.content, mode: item.mode })),
  ];

  const tarballBuffer = createNpmTarball(allFiles);
  const sha512 = `sha512-${crypto.createHash('sha512').update(tarballBuffer).digest('base64')}`;
  const tarballName = `keel-ui-template-vue3-${pkgVersion}.tgz`;

  if (args.dryRun) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: true,
          packageName: PACKAGE_NAME,
          version: pkgVersion,
          commit,
          branch,
          fileCount: allFiles.length,
          tarballBytes: tarballBuffer.length,
          integrity: sha512,
        },
        null,
        2
      )
    );
    return;
  }

  const stageDir = path.join(args.outDir, 'package');
  await fs.rm(stageDir, { recursive: true, force: true });
  await fs.mkdir(args.outDir, { recursive: true });

  for (const file of allFiles) {
    const targetPath = path.join(stageDir, file.path);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, file.content, { mode: file.mode });
  }

  if (!args.stageOnly) {
    const tarballPath = path.join(args.outDir, tarballName);
    await fs.writeFile(tarballPath, tarballBuffer);
    console.log(`✅ 模板包构建完成: ${tarballPath} (${(tarballBuffer.length / 1024).toFixed(1)} KiB, ${allFiles.length} 个文件)`);
    console.log(`   integrity: ${sha512}`);
    console.log(`   publish dir: ${stageDir}`);
  } else {
    console.log(`✅ 模板发布目录已就绪: ${stageDir} (${allFiles.length} 个文件)`);
  }
}

await main();
