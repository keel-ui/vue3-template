#!/usr/bin/env node
// Minimal organization CLI to scaffold a new microapp from the current repo template
// Usage example:
// node scripts/create-microapp.mjs \
//   --name microapp-demo \
//   --target-dir ../ \
//   --port 8082 \
//   --active-rule /subApp/microapp-demo \
//   --api-base /api \
//   [--openapi-url http://host/openapi.json]

import fs from 'fs/promises'
import path from 'path'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import readline from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { exec as execCb, execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execCb)
const runFile = promisify(execFile)
const require = createRequire(import.meta.url)

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

function parseArgs(argv) {
  const args = {}
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (!next || next.startsWith('--')) {
        args[key] = true
      } else {
        args[key] = next
        i++
      }
    }
  }
  return args
}

async function pathExists(p) {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

function printHelp() {
  const help = `
用法: node scripts/create-microapp.mjs [选项]

选项:
  --name <string>                微应用名称 (默认: microapp-<timestamp>)
  --name-zh <string>             微应用中文名称 (可选)
  --description <string>         微应用描述 (可选)
  --target-dir <path>            目标目录 (默认: 上级目录 ../)
  --port <number>                本地开发端口 (默认: 8081)
  --active-rule <path>           微应用激活路由前缀 (默认: /subApp/<name>)
  --api-base <path>              接口 Base 地址 (默认: /api)
  --openapi-url <url>            OpenAPI 地址 (可选)
  --clean                        创建后自动清理 Demo 示例与示例 OpenAPI
  --latest-deps                  显式追最新依赖并刷新锁文件（默认沿用模板版本）
  --skills                       显式从 npm 源同步最新 Skills（默认沿用模板副本）
  --skip-skills                  由调用方负责技能同步，优先于 --skills
  --no-summary                   不打印结尾的 Created microapp / Next steps（由调用方负责）
  --interactive                  进入交互式模式 (如不带任何参数也会进入)
  --help, -h                     显示帮助

示例(参数化):
  node scripts/create-microapp.mjs \\
    --name your-app \\
    --target-dir ../ \\
    --port 8083 \\
    --active-rule /subApp/your-app \\
    --api-base /api \\
    --openapi-url http://your-host/v3/api-docs

示例(交互式):
  node scripts/create-microapp.mjs --interactive
`
  console.log(help)
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true })
}

/**
 * Recursively copy directory with ignore rules
 */
async function copyDir(src, dest, options = {}, rootSrc = src) {
  const { ignore = [] } = options
  await ensureDir(dest)
  const entries = await fs.readdir(src, { withFileTypes: true })
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name)
    const destPath = path.join(dest, entry.name)

    // Calculate path relative to the root copy directory
    const relPath = path.relative(rootSrc, srcPath)

    if (ignore.some(rule => matchIgnore(rule, relPath))) {
      continue
    }
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath, options, rootSrc)
    } else if (entry.isSymbolicLink()) {
      const linkTarget = await fs.readlink(srcPath)
      try {
        await fs.symlink(linkTarget, destPath)
      } catch {
        await fs.copyFile(srcPath, destPath)
      }
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath)
    }
  }
}

function matchIgnore(rule, relPath) {
  // Normalize paths to ignore platform differences
  const normalizedRel = relPath.split(path.sep).join('/')
  const normalizedRule = rule.split(path.sep).join('/')

  // exact match
  if (normalizedRule === normalizedRel) return true

  /** 构建主题目录使用段内通配符，仍按完整路径段匹配。 */
  if (normalizedRule.includes('*/')) {
    const pattern = normalizedRule
      .split('/')
      .map(segment => (segment === '**' ? '.*' : segment.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')))
      .join('/')
    const directoryPattern = pattern.replace(/\/\.\*$/, '(?:/.*)?')
    return new RegExp(`^${directoryPattern}$`).test(normalizedRel)
  }

  // directory glob support (endsWith /**)
  if (normalizedRule.endsWith('/**')) {
    const base = normalizedRule.slice(0, -3)
    // Match exact directory OR file within directory
    // Ensure we match "base" as a complete path segment
    return normalizedRel === base || normalizedRel.startsWith(base + '/')
  }

  // existing single-level wildcard support (endsWith /*)
  if (normalizedRule.endsWith('/*')) {
    const base = normalizedRule.slice(0, -2)
    return normalizedRel.startsWith(base + '/')
  }

  return false
}

async function replaceInFile(filePath, replacements) {
  const exists = await pathExists(filePath)
  if (!exists) return
  const content = await fs.readFile(filePath, 'utf8')
  const next = replacements.reduce((acc, [search, replace]) => acc.replace(search, replace), content)
  if (next !== content) {
    await fs.writeFile(filePath, next, 'utf8')
  }
}

async function deletePath(targetPath) {
  try {
    await fs.rm(targetPath, { recursive: true, force: true })
  } catch {}
}

async function updateJson(filePath, updater) {
  const exists = await pathExists(filePath)
  if (!exists) return
  const text = await fs.readFile(filePath, 'utf8')
  const json = JSON.parse(text)
  const updated = await updater(json)
  await fs.writeFile(filePath, JSON.stringify(updated, null, 2) + '\n', 'utf8')
}

function normalizeFullActiveRule(rule, appName) {
  const targetRule = rule ? String(rule).trim() : `/subApp/${appName}`
  const withLeading = targetRule.startsWith('/') ? targetRule : `/${targetRule}`
  return withLeading.startsWith('/subApp/') ? withLeading : `/subApp${withLeading}`
}

async function writeEnvFiles(targetRoot, appName, apiBase, activeRule, proxyTarget) {
  const fullActiveRule = normalizeFullActiveRule(activeRule, appName)
  const subAppName = fullActiveRule.replace(/^\/subApp\//, '') || appName

  const devEnv = `VITE_SUB_APP_NAME=${subAppName}\nVITE_API_BASE_URL=${apiBase}\nVITE_ACTIVE_RULE=${fullActiveRule}\nVITE_PROXY_TARGET=${proxyTarget}\n`
  const prodEnv = `VITE_SUB_APP_NAME=${subAppName}\nVITE_API_BASE_URL=${apiBase}\nVITE_ACTIVE_RULE=${fullActiveRule}\nVITE_PROXY_TARGET=${proxyTarget}\nVITE_STANDALONE_DEPLOY=false\nVITE_STANDALONE_LAYOUT=true\n`

  // 独立部署生产环境
  const standaloneEnv = `# 独立部署专用环境变量\n# 通过 pnpm build:standalone 触发\n\nVITE_SUB_APP_NAME=${subAppName}\nVITE_API_BASE_URL=${apiBase}\nVITE_ACTIVE_RULE=${fullActiveRule}\nVITE_PROXY_TARGET=${proxyTarget}\n\n# 独立部署标志\nVITE_STANDALONE_DEPLOY=true\n# 独立部署时是否强制显示布局菜单\nVITE_STANDALONE_LAYOUT=true\n`

  const pkgRoot = path.join(targetRoot, 'packages')
  await ensureDir(pkgRoot)
  await fs.writeFile(path.join(pkgRoot, '.env.development'), devEnv, 'utf8')
  await fs.writeFile(path.join(pkgRoot, '.env.production'), prodEnv, 'utf8')
  await fs.writeFile(path.join(pkgRoot, '.env.production.standalone'), standaloneEnv, 'utf8')
}

async function writeNpmrc(targetRoot) {
  const sourceNpmrc = path.resolve(path.join(__dirname, '..', '.npmrc'))
  if (await pathExists(sourceNpmrc)) {
    const content = await fs.readFile(sourceNpmrc, 'utf8')
    await fs.writeFile(path.join(targetRoot, '.npmrc'), content, 'utf8')
  }
}

async function resolveSkillsCliBin() {
  const candidates = [process.env.KEEL_SKILLS_CLI_BIN];

  try {
    candidates.push(require.resolve('@keel-ui/skills-cli/bin/keel-skills.js'));
  } catch {}

  candidates.push(path.resolve(__dirname, '../node_modules/@keel-ui/skills-cli/bin/keel-skills.js'));

  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      return candidate;
    }
  }

  return '';
}

function compareStableVersions(a, b) {
  const parse = version =>
    String(version)
      .replace(/^v/, '')
      .split('-')[0]
      .split('.')
      .map(part => Number(part))
  const [aMajor = 0, aMinor = 0, aPatch = 0] = parse(a)
  const [bMajor = 0, bMinor = 0, bPatch = 0] = parse(b)

  if (aMajor !== bMajor) return aMajor - bMajor
  if (aMinor !== bMinor) return aMinor - bMinor
  return aPatch - bPatch
}

async function getLatestVersion(packageName, major) {
  try {
    const { stdout } = await exec(`npm view ${packageName} versions --json`, {
      cwd: path.resolve(path.join(__dirname, '..')),
      timeout: 6000,
    })
    const rawVersions = JSON.parse(stdout)
    const versions = (Array.isArray(rawVersions) ? rawVersions : [rawVersions]).filter(
      version => typeof version === 'string' && version.startsWith(major + '.') && /^\d+\.\d+\.\d+$/.test(version)
    )

    if (versions.length === 0) {
      return null
    }

    return versions.sort(compareStableVersions).at(-1)
  } catch (error) {
    console.warn(`[WARN] 无法获取 ${packageName} 的最新版本:`, error.message)
    return null
  }
}

// 只更新模板声明的稳定版，避免跨主版本、降级或覆盖本地协议。
async function updateKeelDependencies(manifest) {
  for (const deps of [manifest.dependencies, manifest.devDependencies]) {
    for (const [name, range] of Object.entries(deps ?? {})) {
      if (!/^@keel-ui\/[a-z0-9-]+$/.test(name)) continue
      const match = /^([~^]?)(\d+\.\d+\.\d+)$/.exec(range)
      if (!match) continue
      const [, prefix, previous] = match
      const latest = await getLatestVersion(name, previous.split('.')[0])
      if (!latest || compareStableVersions(latest, previous) <= 0) continue
      deps[name] = prefix + latest
      console.log(`  更新 ${name}: ${range} -> ${deps[name]}`)
    }
  }
}

// 先验证显式输入，失败时目标目录尚未创建，不会误用模板示例继续生成。
async function downloadOpenapi(openapiUrl) {
  const url = new URL(openapiUrl)
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('OpenAPI 地址仅支持 HTTP(S)')
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!res.ok) throw new Error(`OpenAPI 下载失败 (HTTP ${res.status})`)
  const body = await res.text()
  let spec
  try {
    spec = JSON.parse(body)
  } catch (error) {
    throw new Error('OpenAPI 响应不是有效 JSON', { cause: error })
  }
  if (!(typeof spec?.openapi === 'string' && /^3\.\d+\.\d+/.test(spec.openapi) || spec?.swagger === '2.0') ||
      !spec.paths || typeof spec.paths !== 'object' || Array.isArray(spec.paths)) {
    throw new Error('OpenAPI 契约需要版本信息及 paths 对象')
  }
  return body
}

async function runCommand(command, args, cwd, { timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    let timer = null
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32' && command === 'pnpm'
    })

    if (timeout > 0) {
      timer = setTimeout(() => {
        try {
          child.kill('SIGTERM')
        } catch {}
        reject(new Error(`命令执行超时（${timeout}ms）：${command} ${args.join(' ')}`))
      }, timeout)
    }

    child.on('error', err => {
      if (timer) clearTimeout(timer)
      reject(err)
    })
    child.on('exit', code => {
      if (timer) clearTimeout(timer)
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`${command} ${args.join(' ')} exited with code ${code}`))
      }
    })
  })
}

async function askQuestions(defaults) {
  const rl = readline.createInterface({ input, output })
  const answers = {}
  try {
    answers.appName = (await rl.question(`请输入微应用名称 [${defaults.appName}]: `)) || defaults.appName
    answers.targetDir = (await rl.question(`请输入目标目录 [${defaults.targetDir}]: `)) || defaults.targetDir
    const portStr = (await rl.question(`请输入本地端口 [${defaults.port}]: `)) || String(defaults.port)
    answers.port = Number(portStr)
    const defaultActiveRule = `/subApp/${answers.appName}`
    answers.activeRule =
      (await rl.question(`请输入激活路由前缀(如 /subApp/my-app) [${defaultActiveRule}]: `)) || defaultActiveRule
    answers.apiBase = (await rl.question(`请输入接口 Base(如 /api) [${defaults.apiBase}]: `)) || defaults.apiBase
    answers.proxyTarget =
      (await rl.question(`请输入代理目标(如 http://127.0.0.1:3000) [${defaults.proxyTarget}]: `)) ||
      defaults.proxyTarget
    answers.openapiUrl = (await rl.question(`OpenAPI 地址(可留空): `)) || ''

    const gitInit = (await rl.question(`是否初始化 Git 仓库? (y/N): `)).trim().toLowerCase() === 'y'
    answers.git = { enable: gitInit }
    if (gitInit) {
      answers.git.remoteUrl = (await rl.question(`远程仓库 URL(如 git@github.com:org/repo.git，可留空): `)).trim()
    }
    console.log('')
    return answers
  } finally {
    await rl.close()
  }
}

async function gitInitAndPush(cwd, remoteUrl) {
  try {
    await exec('git --version')
  } catch {
    console.warn('[WARN] 未检测到 git，已跳过仓库初始化。')
    return
  }
  try {
    await exec('git init', { cwd })
    await exec('git add .', { cwd })
    await exec('git commit --no-verify -m "feat: init microapp"', { cwd })
    await exec('git branch -M main', { cwd })
    if (remoteUrl) {
      await runFile('git', ['remote', 'add', '--', 'origin', remoteUrl], { cwd })
      try {
        await exec('git push -u origin main', { cwd })
      } catch (e) {
        console.warn(`[WARN] 首次推送失败: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  } catch (e) {
    console.warn(`[WARN] Git 初始化失败: ${e instanceof Error ? e.message : String(e)}`)
  }
}

async function main() {
  const args = parseArgs(process.argv)
  if (args.help || args.h) {
    printHelp()
    return
  }

  for (const key of ['name', 'name-zh', 'description', 'target-dir', 'port', 'active-rule', 'api-base', 'proxy-target', 'openapi-url']) {
    if (args[key] === true) throw new Error(`--${key} 缺少参数值`)
  }

  const defaults = {
    appName: 'microapp-' + Date.now(),
    targetDir: path.resolve(process.cwd(), '..'),
    port: 8081,
    apiBase: '/api',
    proxyTarget: 'http://localhost:3000'
  }

  const interactive =
    !!args.interactive ||
    (!args.name &&
      !args['target-dir'] &&
      !args.port &&
      !args['active-rule'] &&
      !args['api-base'] &&
      !args['openapi-url'])

  let appName, targetDir, port, activeRule, apiBase, proxyTarget, openapiUrl, gitAnswers
  if (interactive) {
    const a = await askQuestions(defaults)
    appName = String(a.appName)
    targetDir = path.resolve(String(a.targetDir))
    port = Number(a.port)
    activeRule = String(a.activeRule)
    apiBase = String(a.apiBase)
    proxyTarget = String(a.proxyTarget)
    openapiUrl = a.openapiUrl ? String(a.openapiUrl) : ''
    gitAnswers = a.git
  } else {
    appName = String(args.name || defaults.appName)
    targetDir = path.resolve(String(args['target-dir'] || defaults.targetDir))
    port = Number(args.port || defaults.port)
    activeRule = String(args['active-rule'] || `/subApp/${appName}`)
    apiBase = String(args['api-base'] || defaults.apiBase)
    proxyTarget = String(args['proxy-target'] || defaults.proxyTarget)
    openapiUrl = args['openapi-url'] ? String(args['openapi-url']) : ''
    gitAnswers = { enable: false }
  }

  const repoRoot = path.resolve(path.join(__dirname, '..'))
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(appName)) throw new Error('无效项目名，请使用小写字母、数字及连字符')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口必须是 1 至 65535 的整数')
  if ([apiBase, activeRule, proxyTarget].some(value => /[\r\n\0]/.test(value))) throw new Error('环境配置不能包含换行或空字符')
  if (gitAnswers.remoteUrl && !/^(?:https?:\/\/|ssh:\/\/|git@)[^\s]+$/.test(gitAnswers.remoteUrl)) throw new Error('请使用 HTTP(S) 或 SSH Git 地址')
  const targetRoot = path.join(targetDir, appName)

  // 检查最近已存在的父目录，兼容尚未创建的多级目录和符号链接。
  let ancestor = targetDir
  while (!(await pathExists(ancestor))) {
    const parent = path.dirname(ancestor)
    if (ancestor === parent) throw new Error('无法解析目标目录')
    ancestor = parent
  }
  const relative = path.relative(await fs.realpath(repoRoot), await fs.realpath(ancestor))
  if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) {
    throw new Error('不能在模板内部创建项目')
  }

  if (await pathExists(targetRoot)) {
    throw new Error(`Target directory already exists: ${targetRoot}`)
  }

  const contract = openapiUrl ? await downloadOpenapi(openapiUrl) : null

  await ensureDir(targetDir)
  await fs.mkdir(targetRoot)

  // Copy template (current repo) to target, excluding non-template dirs
  await copyDir(repoRoot, targetRoot, {
    ignore: [
      '.git',
      '.git/**',
      '.agent/skills/**',
      '.cursor/skills/**',
      '.claude/skills/**',
      '.trae/skills/**',
      '.DS_Store',
      '.env.local',
      'packages/.env.local',
      'packages/.env.development.local',
      'packages/.env.production.local',
      'packages/.env.production.standalone.local',
      'node_modules/**',
      'packages/node_modules/**',
      'packages/dist/**',
      'packages/mock/**',
      '.codegraph/**',
      'specs/archive/**',
      'docs/architecture/historical-findings.md',
      'dist/**',
    ],
  })

  // 排除模板历史归档内容后，保留 specs/archive 空目录占位，确保新建工程通过 pnpm check:agents
  await ensureDir(path.join(targetRoot, 'specs/archive'))
  await fs.writeFile(path.join(targetRoot, 'specs/archive/.gitkeep'), '', 'utf8')

  // 只移除脚手架与模板仓库专用脚本及发版工作流，保留项目运行时依赖的脚本
  await deletePath(path.join(targetRoot, 'scripts/create-microapp.mjs'))
  await deletePath(path.join(targetRoot, 'scripts/update-keel-versions.mjs'))
  await deletePath(path.join(targetRoot, 'scripts/pack-template-package.mjs'))
  await deletePath(path.join(targetRoot, '.github/workflows/release-template.yml'))

  // 移除仅属于模板仓自身的 pack:template 脚本
  await updateJson(path.join(targetRoot, 'package.json'), json => {
    if (json.scripts && Object.prototype.hasOwnProperty.call(json.scripts, 'pack:template')) {
      delete json.scripts['pack:template']
    }
    return json
  })

  // Ensure pnpm workspace and lockfile exist
  const srcWorkspace = path.join(repoRoot, 'pnpm-workspace.yaml')
  const dstWorkspace = path.join(targetRoot, 'pnpm-workspace.yaml')
  if (!(await pathExists(dstWorkspace)) && (await pathExists(srcWorkspace))) {
    await fs.copyFile(srcWorkspace, dstWorkspace)
  }

  // Ensure pnpm lockfiles exist for CI with --frozen-lockfile
  const srcRootLock = path.join(repoRoot, 'pnpm-lock.yaml')
  const dstRootLock = path.join(targetRoot, 'pnpm-lock.yaml')
  if (!(await pathExists(dstRootLock)) && (await pathExists(srcRootLock))) {
    await fs.copyFile(srcRootLock, dstRootLock)
  }

  // 更新 index.html 标题为应用中文名或英文名
  const appTitle = String(args['name-zh'] || appName).replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch])
  await replaceInFile(path.join(targetRoot, 'packages/index.html'), [[/<title>[\s\S]*?<\/title>/i, `<title>${appTitle}</title>`]])

  // Update vite server port and origin (仅替换配置项，避免误伤注释)
  const viteConfigPath = path.join(targetRoot, 'packages/vite.config.ts')
  await replaceInFile(viteConfigPath, [
    [/(\bport:\s*)\d+/, `$1${port}`],
    [/(\borigin:\s*')http:\/\/localhost:\d+(')/, `$1http://localhost:${port}$2`]
  ])

  // Update micro-config.json
  const fullActiveRule = normalizeFullActiveRule(activeRule, appName)
  const subAppName = fullActiveRule.replace(/^\/subApp\//, '') || appName
  const displayName = String(args['name-zh'] || appName)
  const appDesc = String(args.description || `${displayName}（qiankun 微前端子应用）`)
  await updateJson(path.join(targetRoot, 'micro-config.json'), json => {
    json.name = displayName
    json.description = appDesc
    json.app = json.app || {}
    json.app.name = displayName
    json.app.subAppName = subAppName
    json.app.description = appDesc
    json.app.port = port
    json.app.entry = `http://localhost:${port}${fullActiveRule}/`
    json.app.activeRule = fullActiveRule
    json.development = json.development || {}
    json.development.proxy = {
      [apiBase]: {
        target: proxyTarget,
        changeOrigin: true,
      },
    }
    json.production = json.production || {}
    json.production.publicPath = `/${subAppName}/`
    return json
  })

  // Write env files
  await writeEnvFiles(targetRoot, appName, apiBase, fullActiveRule, proxyTarget)

  // Write .npmrc from current repo if exists
  await writeNpmrc(targetRoot)

  if (contract) {
    await ensureDir(path.join(targetRoot, 'openapi'))
    await fs.writeFile(path.join(targetRoot, 'openapi/openapi.json'), contract, 'utf8')
  }

  // @keel-ui/create 等调用方传 --skip-skills 时由其自行同步，这里不再同步也不告警
  const skipSkills = Boolean(args['skip-skills']) || !args.skills
  let skillsSynced = false
  if (!skipSkills) {
    // 直接使用当前仓库已安装的 skills-cli（Node）同步最新 skills，避免在新项目里先执行 pnpm install
    console.log('\n📦 同步最新 skills...')
    const skillsCliBin = await resolveSkillsCliBin()
    if (skillsCliBin) {
      try {
        await runCommand('node', [skillsCliBin, 'sync'], targetRoot)
        await runCommand('node', ['scripts/check-skills.mjs'], targetRoot)
        skillsSynced = true
        console.log('  ✓ skills 同步完成（Node CLI）')
      } catch (e) {
        console.warn(`[WARN] Node 方式同步 skills 失败：${e instanceof Error ? e.message : String(e)}`)
      }
    } else {
      console.warn('[WARN] 未找到可执行的 @keel-ui/skills-cli，跳过 Node 同步。')
    }

    if (!skillsSynced) {
      console.warn('[WARN] skills 未自动同步，请确认仓库已安装 @keel-ui/skills-cli 或通过环境变量指定 KEEL_SKILLS_CLI_BIN')
    }
  }

  // Remove scaffold UI & api in generated project
  await deletePath(path.join(targetRoot, 'packages/src/views/Scaffold'))
  await deletePath(path.join(targetRoot, 'packages/src/api/scaffold.ts'))
  // Remove scaffold route from router only if present (avoid breaking trailing commas / Prettier format)
  const routerPath = path.join(targetRoot, 'packages/src/router/index.ts')
  if (await pathExists(routerPath)) {
    const routerRaw = await fs.readFile(routerPath, 'utf8')
    if (/path:\s*['"]\/scaffold['"]/.test(routerRaw)) {
      await replaceInFile(routerPath, [
        [/\n?\s*\{\s*path:\s*['"]\/scaffold['"][\s\S]*?\},?\n?/m, '\n'],
        [/,\s*,/g, ','],
      ])
    }
  }
  // Remove scaffold proxy from vite config if present
  await replaceInFile(path.join(targetRoot, 'packages/vite.config.ts'), [
    [/,\s*['"]\/scaffold-api['"]:\s*\{[\s\S]*?\}\s*/m, '']
  ])

  for (const [file, name] of [['package.json', `${appName}-workspace`], ['packages/package.json', appName]]) {
    await updateJson(path.join(targetRoot, file), async json => {
      json.name = name
      if (args['latest-deps']) await updateKeelDependencies(json)
      return json
    })
  }

  /** 显式升级后同步工作区锁文件，禁止生成 manifest/lock 不一致的项目。 */
  if (args['latest-deps']) {
    await runCommand('pnpm', ['install', '--lockfile-only', '--no-frozen-lockfile', '--strict-peer-dependencies', '--ignore-scripts', '--ignore-pnpmfile'], targetRoot)
  }

  // Git init & optional remote push
  if (gitAnswers && gitAnswers.enable) {
    await gitInitAndPush(targetRoot, gitAnswers.remoteUrl || '')
  }

  // 调用方传 --no-summary 时由其输出后续步骤，避免出现两份不一致的提示
  if (args['no-summary']) return

  // Print next steps
  const steps = [
    `cd ${targetRoot}`,
    ...(skipSkills
      ? []
      : [skillsSynced ? '(skills 已自动同步)' : '(skills 未自动同步，请检查 @keel-ui/skills-cli 安装或 KEEL_SKILLS_CLI_BIN)']),
    'pnpm install --frozen-lockfile',
    openapiUrl ? 'pnpm generate:api' : '(optional) pnpm generate:api',
    'pnpm dev'
  ].join('\n')
  console.log(`\nCreated microapp at: ${targetRoot}\n\nNext steps:\n${steps}\n`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
