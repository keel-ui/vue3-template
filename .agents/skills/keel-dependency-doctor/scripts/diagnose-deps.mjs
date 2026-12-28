#!/usr/bin/env node

/**
 * 确定性前端 / 移动端微应用依赖体检与升级预演脚本（纯本地只读，零外部依赖、零网络请求）。
 *
 * 用法：
 *   node diagnose-deps.mjs [--pkg <path/to/package.json>] [--mode auto|pc|mobile] [--file <source>] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findRetiredEntry,
  inspectConsumptionImports,
  policy,
  resolveManifestGenerationPolicy,
} from './consumption.bundle.mjs';

/** 移动端微应用严禁引入的 PC 端依赖清单。 */
const PC_ONLY_DEPS = [
  policy.defaultImport,
  ...policy.domainPackages.filter(name => !name.endsWith('/tokens')),
  'ant-design-vue',
  'antdv-next',
  '@antdv-next/icons',
  'vxe-table',
  'vxe-pc-ui',
];

/** 安装后需要留意首屏加载边界的第三方运行时。 */
const HEAVY_RUNTIME_DEPS = ['monaco-editor', 'echarts'];

function parseArgs(argv) {
  const opts = { pkgPath: path.resolve(process.cwd(), 'package.json'), mode: 'auto', json: false, files: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pkg' && argv[i + 1]) {
      opts.pkgPath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--mode' && argv[i + 1]) {
      opts.mode = argv[i + 1];
      i += 1;
    } else if (arg === '--file' && argv[i + 1]) {
      opts.files.push(path.resolve(argv[++i]));
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

/** 识别项目形态（移动端还是 PC 端）。 */
function detectProjectMode(pkg, requestedMode) {
  if (requestedMode === 'pc' || requestedMode === 'mobile') return requestedMode;
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  if (allDeps.vant || allDeps['@keel-ui/mobile-formily'] || allDeps['@capacitor/core']) {
    return 'mobile';
  }
  return 'pc';
}

/** 解析单个严格 SemVer 版本（保留预发布语义，剥离 +build 元数据，兼容部分版本如 1.2）。 */
function parseSemverStruct(raw, allowPartial = false) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '');
  if (!cleaned) return null;
  const plusIdx = cleaned.indexOf('+');
  const coreAndPre = plusIdx === -1 ? cleaned : cleaned.slice(0, plusIdx);
  const dashIdx = coreAndPre.indexOf('-');
  const corePart = dashIdx === -1 ? coreAndPre : coreAndPre.slice(0, dashIdx);
  const prePart = dashIdx === -1 ? '' : coreAndPre.slice(dashIdx + 1);

  const nums = corePart.split('.');
  if (nums.length > 3 || (!allowPartial && nums.length !== 3)) return null;
  if (nums.some(n => !/^(?:0|[1-9]\d*)$/.test(n))) return null;

  let prerelease = [];
  if (dashIdx !== -1) {
    if (!prePart) return null;
    prerelease = prePart.split('.').map(id => {
      if (!/^[0-9A-Za-z-]+$/.test(id)) return null;
      return /^\d+$/.test(id) ? Number(id) : id;
    });
    if (prerelease.some(id => id === null)) return null;
  }

  return {
    major: Number(nums[0]),
    minor: nums[1] !== undefined ? Number(nums[1]) : 0,
    patch: nums[2] !== undefined ? Number(nums[2]) : 0,
    parts: nums.length,
    prerelease,
  };
}

function parseSemverCore(raw) {
  const unwrapped = unwrapNpmAlias(raw);
  const m = /^(?:workspace:)?[\^~>=v\s]*(\d+)\.(\d+)\.(\d+)/.exec(unwrapped);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function compareCoreTuple(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function compareSemverStruct(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  const aPre = a.prerelease || [];
  const bPre = b.prerelease || [];
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;
  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;
    const x = aPre[i];
    const y = bPre[i];
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    if (typeof x === 'number') return -1;
    if (typeof y === 'number') return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

function unwrapNpmAlias(raw) {
  const trimmed = String(raw || '').trim();
  const aliasMatch = /^npm:(?:@[^/@]+\/)?[^@]+@(.+)$/i.exec(trimmed);
  return aliasMatch ? aliasMatch[1].trim() : trimmed;
}

const ZERO_PRE_MIN = (major, minor, patch) => ({ major, minor, patch, parts: 3, prerelease: [0] });
const STABLE_VER = (major, minor, patch) => ({ major, minor, patch, parts: 3, prerelease: [] });

/** 将单条 SemVer 比较子句转为区间边界对象（解析失败返回 null，由上层按缺证据处理）。 */
function comparatorToInterval(clause) {
  const trimmed = clause.trim();
  if (!trimmed) return null;
  if (trimmed === '*' || /^x$/i.test(trimmed)) {
    return { low: STABLE_VER(0, 0, 0), lowInc: true, high: null, highInc: false, preTuple: null };
  }

  // X-range: 1.x / 1.* / 1.2.x / 1.2.*
  const xMatch = /^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(x|\*))?$/i.exec(trimmed);
  if (xMatch && (xMatch[2] === undefined || /^[x*]$/i.test(xMatch[2]) || /^[x*]$/i.test(xMatch[3] || ''))) {
    const maj = Number(xMatch[1]);
    if (xMatch[2] === undefined || /^[x*]$/i.test(xMatch[2])) {
      return {
        low: STABLE_VER(maj, 0, 0),
        lowInc: true,
        high: ZERO_PRE_MIN(maj + 1, 0, 0),
        highInc: false,
        preTuple: null,
      };
    }
    const min = Number(xMatch[2]);
    return {
      low: STABLE_VER(maj, min, 0),
      lowInc: true,
      high: ZERO_PRE_MIN(maj, min + 1, 0),
      highInc: false,
      preTuple: null,
    };
  }

  const opMatch = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(trimmed);
  if (!opMatch) return null;
  const op = opMatch[1] || '=';
  const v = parseSemverStruct(opMatch[2], true);
  if (!v) return null;

  const hasPre = v.prerelease.length > 0;
  const preTuple = hasPre ? [v.major, v.minor, v.patch] : null;

  if (op === '=') {
    if (v.parts === 1) {
      return {
        low: STABLE_VER(v.major, 0, 0),
        lowInc: true,
        high: ZERO_PRE_MIN(v.major + 1, 0, 0),
        highInc: false,
        preTuple: null,
      };
    }
    if (v.parts === 2) {
      return {
        low: STABLE_VER(v.major, v.minor, 0),
        lowInc: true,
        high: ZERO_PRE_MIN(v.major, v.minor + 1, 0),
        highInc: false,
        preTuple: null,
      };
    }
    return { low: v, lowInc: true, high: v, highInc: true, preTuple, exactPre: hasPre };
  }

  if (op === '^') {
    let high;
    if (v.parts === 1) {
      high = ZERO_PRE_MIN(v.major + 1, 0, 0);
    } else if (v.parts === 2) {
      high = v.major > 0 ? ZERO_PRE_MIN(v.major + 1, 0, 0) : ZERO_PRE_MIN(0, v.minor + 1, 0);
    } else {
      high =
        v.major > 0
          ? ZERO_PRE_MIN(v.major + 1, 0, 0)
          : v.minor > 0
            ? ZERO_PRE_MIN(0, v.minor + 1, 0)
            : ZERO_PRE_MIN(0, 0, v.patch + 1);
    }
    return { low: v, lowInc: true, high, highInc: false, preTuple };
  }

  if (op === '~') {
    const high = v.parts === 1 ? ZERO_PRE_MIN(v.major + 1, 0, 0) : ZERO_PRE_MIN(v.major, v.minor + 1, 0);
    return { low: v, lowInc: true, high, highInc: false, preTuple };
  }

  if (op === '>=') {
    return { low: v, lowInc: true, high: null, highInc: false, preTuple };
  }
  if (op === '>') {
    if (v.parts === 1)
      return { low: STABLE_VER(v.major + 1, 0, 0), lowInc: true, high: null, highInc: false, preTuple: null };
    if (v.parts === 2)
      return { low: STABLE_VER(v.major, v.minor + 1, 0), lowInc: true, high: null, highInc: false, preTuple: null };
    return { low: v, lowInc: false, high: null, highInc: false, preTuple };
  }
  if (op === '<=') {
    if (v.parts === 1)
      return {
        low: STABLE_VER(0, 0, 0),
        lowInc: true,
        high: ZERO_PRE_MIN(v.major + 1, 0, 0),
        highInc: false,
        preTuple: null,
      };
    if (v.parts === 2)
      return {
        low: STABLE_VER(0, 0, 0),
        lowInc: true,
        high: ZERO_PRE_MIN(v.major, v.minor + 1, 0),
        highInc: false,
        preTuple: null,
      };
    return { low: STABLE_VER(0, 0, 0), lowInc: true, high: v, highInc: true, preTuple };
  }
  if (op === '<') {
    // 完整 3 段稳定版比较符（如 <1.9.0）不得提前缩为 <1.9.0-0，
    // 否则在复合比较组（如 >=1.9.0-rc.1 <1.9.0、>=1.8.7 <1.9.0-rc.3 <1.9.0）求交集时会错误丢弃合法预发布分支；
    // 仅缩写比较符（<1 / <1.9）按 node-semver 规则归一化至 -0 上界。
    const upper = !hasPre && v.parts < 3 ? ZERO_PRE_MIN(v.major, v.minor, v.patch) : v;
    return { low: STABLE_VER(0, 0, 0), lowInc: true, high: upper, highInc: false, preTuple };
  }
  return null;
}

function intersectIntervals(a, b) {
  let low = a.low;
  let lowInc = a.lowInc;
  const lowCmp = compareSemverStruct(b.low, a.low);
  if (lowCmp > 0) {
    low = b.low;
    lowInc = b.lowInc;
  } else if (lowCmp === 0) {
    lowInc = a.lowInc && b.lowInc;
  }

  let high = a.high;
  let highInc = a.highInc;
  if (!high) {
    high = b.high;
    highInc = b.highInc;
  } else if (b.high) {
    const highCmp = compareSemverStruct(b.high, high);
    if (highCmp < 0) {
      high = b.high;
      highInc = b.highInc;
    } else if (highCmp === 0) {
      highInc = a.highInc && b.highInc;
    }
  }

  if (high) {
    const emptyCmp = compareSemverStruct(low, high);
    if (emptyCmp > 0 || (emptyCmp === 0 && !(lowInc && highInc))) return null;
  }

  const preTuples = [
    ...(a.preTuples || (a.preTuple ? [a.preTuple] : [])),
    ...(b.preTuples || (b.preTuple ? [b.preTuple] : [])),
  ];
  return {
    low,
    lowInc,
    high,
    highInc,
    preTuples,
    exactPre: Boolean(a.exactPre || b.exactPre),
  };
}

/** 将完整 SemVer Range 字符串解析为区间并集（解析失败返回 null）。 */
function parseRangeIntervals(rangeStr) {
  const raw = String(rangeStr || '').trim();
  if (!raw) return null;
  const branches = raw.split('||').map(b => b.trim());
  if (branches.some(b => !b)) return null;

  const intervals = [];
  for (const branch of branches) {
    const hyphenMatch = /^([^\s]+)\s+-\s+([^\s]+)$/.exec(branch);
    let clauses;
    if (hyphenMatch) {
      clauses = [`>=${hyphenMatch[1]}`, `<=${hyphenMatch[2]}`];
    } else {
      clauses = branch
        .replace(/([<>]=?|\^|~|=)\s+/g, '$1')
        .split(/\s+/)
        .filter(Boolean);
    }
    if (clauses.length === 0) return null;

    let acc = { low: STABLE_VER(0, 0, 0), lowInc: true, high: null, highInc: false, preTuples: [], exactPre: false };
    for (const clause of clauses) {
      const iv = comparatorToInterval(clause);
      if (!iv) return null;
      acc = intersectIntervals(acc, iv);
      if (!acc) break;
    }
    if (acc) intervals.push(acc);
  }
  return intervals;
}

function intervalContainedIn(actualIv, expectedIv) {
  // 检查 actualIv 涉及的全部预发布三元组（含下界、精确值与上界如 <1.9.0-rc.3 / <=1.9.0-rc.2）：
  // 仅当 actualIv 与 [X.Y.Z-0, X.Y.Z) 存在非空交集（即实际允许命中该三元组上的预发布版本）时，
  // 才要求 expectedIv 同样显式允许该三元组上的预发布（从而合法放行 <1.9.0-0 这类排除预发布的边界写法）。
  const candidateTuples = [...(actualIv.preTuples || [])];
  if (actualIv.low.prerelease.length > 0) {
    candidateTuples.push([actualIv.low.major, actualIv.low.minor, actualIv.low.patch]);
  }
  if (actualIv.high && actualIv.high.prerelease.length > 0) {
    candidateTuples.push([actualIv.high.major, actualIv.high.minor, actualIv.high.patch]);
  }
  for (const targetTuple of candidateTuples) {
    const admittedPreSlice = intersectIntervals(actualIv, {
      low: ZERO_PRE_MIN(targetTuple[0], targetTuple[1], targetTuple[2]),
      lowInc: true,
      high: STABLE_VER(targetTuple[0], targetTuple[1], targetTuple[2]),
      highInc: false,
      preTuples: [],
      exactPre: false,
    });
    if (!admittedPreSlice) continue;
    const expectedAllowsPre = (expectedIv.preTuples || []).some(
      t => t[0] === targetTuple[0] && t[1] === targetTuple[1] && t[2] === targetTuple[2]
    );
    if (!expectedAllowsPre) return false;
  }

  const lowCmp = compareSemverStruct(actualIv.low, expectedIv.low);
  if (lowCmp < 0 || (lowCmp === 0 && actualIv.lowInc && !expectedIv.lowInc)) return false;

  if (expectedIv.high) {
    if (!actualIv.high) return false;
    const highCmp = compareSemverStruct(actualIv.high, expectedIv.high);
    if (highCmp > 0 || (highCmp === 0 && actualIv.highInc && !expectedIv.highInc)) return false;
  }
  return true;
}

/**
 * 严格判定已声明的 Peer 规格是否满足目标 SemVer 范围（保留预发布语义，解包 npm: 别名，无法解析时显式返回 unverifiable）。
 *
 * @returns {'satisfied' | 'incompatible' | 'unverifiable'}
 */
function evaluatePeerSpec(actualSpec, expectedRange) {
  const raw = String(actualSpec || '').trim();
  if (!raw) return 'unverifiable';
  if (/^(?:workspace|catalog|file|link|portal|patch):/i.test(raw)) return 'unverifiable';

  const unwrapped = unwrapNpmAlias(raw);
  if (/^(?:https?|git(?:\+https?)?|github|gitlab|bitbucket):/i.test(unwrapped)) return 'unverifiable';

  const actualIntervals = parseRangeIntervals(unwrapped);
  const expectedIntervals = parseRangeIntervals(expectedRange);
  if (!actualIntervals || !expectedIntervals) return 'unverifiable';
  if (actualIntervals.length === 0) return 'incompatible';

  // actualRange 的每个分支都必须被 expectedRange 的至少一个分支完整覆盖（允许合并相邻区间）
  for (const actualIv of actualIntervals) {
    const covered = expectedIntervals.some(expIv => intervalContainedIn(actualIv, expIv));
    if (!covered) return 'incompatible';
  }
  return 'satisfied';
}

function formatRecommendedPeerSpec(range) {
  const trimmed = String(range || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('||') || trimmed.includes(' ')) return `'${trimmed}'`;
  return trimmed.startsWith('>=') ? `^${trimmed.slice(2).trim()}` : trimmed;
}

/** 诊断给定 package.json 对象并返回结构化体检结果。 */
export function diagnosePackageManifest(pkg, requestedMode = 'auto', files = []) {
  const deps = pkg?.dependencies || {};
  const devDeps = pkg?.devDependencies || {};
  const allDeps = { ...pkg?.peerDependencies, ...pkg?.optionalDependencies, ...deps, ...devDeps };
  const mode = detectProjectMode(pkg || {}, requestedMode);
  const findings = [];
  const genDecision =
    typeof resolveManifestGenerationPolicy === 'function'
      ? resolveManifestGenerationPolicy(allDeps)
      : { status: 'verified', generation: 'v3', consumptionMode: 'meta', activePolicy: policy };
  const activeGen = genDecision.generation === 'v4' ? 'v4' : 'v3';
  const activePolicy = genDecision.activePolicy || policy;
  const activePackageRanges = activePolicy.packageRanges || policy.packageRanges;
  const activeMinVersions = activePolicy.minVersions || {};
  const activeMigration = activePolicy.migrationCommand || policy.migrationCommand;

  // 1. 移动端跨端误引 PC 依赖检查
  if (mode === 'mobile') {
    for (const forbidden of PC_ONLY_DEPS) {
      if (allDeps[forbidden]) {
        findings.push({
          level: 'error',
          code: 'MOBILE_FORBIDDEN_PC_DEP',
          pkg: forbidden,
          version: allDeps[forbidden],
          message: `移动端项目禁止引入 PC 端依赖 "${forbidden}"，请移除并改用 Vant 4 或 @keel-ui/mobile-formily。`,
        });
      }
    }
  }

  if (genDecision.status === 'unknown-higher-version') {
    findings.push({
      level: 'error',
      code: 'KEEL_UNKNOWN_HIGHER_VERSION',
      pkg: genDecision.unknownHigherVersion.pkg,
      version: genDecision.unknownHigherVersion.version,
      message: `版本 ${genDecision.unknownHigherVersion.version} 超出当前离线消费契约已验证上限，无法自动校验兼容矩阵。`,
    });
  } else if (genDecision.status === 'mixed') {
    findings.push({
      level: 'error',
      code: 'KEEL_MIXED_UI_GENERATION',
      pkg: '@keel-ui/*',
      version: 'v3 + v4',
      message: '检测到同一工程混装 v3（ant-design-vue / 3.x UI 包）与 v4（antdv-next / 4.x UI 包），必须整组统一代际。',
    });
  } else if (genDecision.status === 'unverified-prerelease') {
    findings.push({
      level: 'error',
      code: 'KEEL_UNVERIFIED_PRERELEASE',
      pkg: genDecision.unverifiedPrerelease.pkg,
      version: genDecision.unverifiedPrerelease.version,
      message: `预发布版本 ${genDecision.unverifiedPrerelease.version} 未经当前消费契约验证，已禁用自动安装与升级建议。`,
    });
  }

  if (mode === 'pc' && genDecision.generation === 'v4') {
    for (const forbidden of activePolicy.forbiddenLibraries || ['ant-design-vue', '@ant-design/icons-vue']) {
      if (allDeps[forbidden]) {
        findings.push({
          level: 'error',
          code: 'KEEL_WRONG_UI_PEER',
          pkg: forbidden,
          version: allDeps[forbidden],
          message: `Keel v4 项目禁止依赖旧底座 "${forbidden}"，请替换为 antdv-next@^1.8.7 / @antdv-next/icons@^1.1.2。`,
          fix: `pnpm remove ${forbidden} && pnpm add ${forbidden.includes('icons') ? '@antdv-next/icons@^1.1.2' : 'antdv-next@^1.8.7'}`,
          migration: `${activeMigration} --dry-run`,
        });
      }
    }
  } else if (mode === 'pc' && genDecision.generation === 'v3') {
    for (const forbidden of activePolicy.forbiddenLibraries || ['antdv-next', '@antdv-next/icons']) {
      if (allDeps[forbidden]) {
        findings.push({
          level: 'error',
          code: 'KEEL_WRONG_UI_PEER',
          pkg: forbidden,
          version: allDeps[forbidden],
          message: `Keel v3 项目禁止跨代混装 "${forbidden}"，请保持 ant-design-vue@^4.0.7 或整组升级至 v4。`,
        });
      }
    }
  }

  // 2. 依据消费契约核验全部已声明 @keel-ui/* 包的必需 Peer 约束交集（与依赖声明顺序无关，覆盖仅 UI 中立包场景）
  if (mode === 'pc' && genDecision.status !== 'unknown-higher-version') {
    const requiredPeersMap = activePolicy.requiredPeersByPackage || {};
    const aggregatedRequiredPeers = new Map();
    const sortedKeelNames = Object.keys(allDeps)
      .filter(name => name.startsWith('@keel-ui/'))
      .sort((a, b) => a.localeCompare(b, 'en'));

    for (const pkgName of sortedKeelNames) {
      const pkgPeers = requiredPeersMap[pkgName];
      if (!pkgPeers) continue;
      for (const [peerName, expectedRange] of Object.entries(pkgPeers)) {
        if (!aggregatedRequiredPeers.has(peerName)) {
          aggregatedRequiredPeers.set(peerName, []);
        }
        aggregatedRequiredPeers.get(peerName).push({ range: expectedRange, pkg: pkgName });
      }
    }

    const genLabel =
      genDecision.generation === 'v4' || genDecision.generation === 'v3' ? genDecision.generation : '契约';
    const sortedPeers = [...aggregatedRequiredPeers.entries()].sort(([a], [b]) => a.localeCompare(b, 'en'));
    for (const [peerName, constraints] of sortedPeers) {
      const owners = [...new Set(constraints.map(c => c.pkg))].join('、');
      const distinctRanges = [...new Set(constraints.map(c => c.range))];
      const recommendedRange = distinctRanges[distinctRanges.length - 1] || '';

      if (!Object.prototype.hasOwnProperty.call(allDeps, peerName)) {
        findings.push({
          level: 'error',
          code: 'KEEL_MISSING_REQUIRED_PEER',
          pkg: peerName,
          version: '(missing)',
          message: `Keel ${genLabel} 包（${owners}）要求必需 Peer "${peerName}"（${distinctRanges.join(' 且 ')}），当前清单缺失。`,
          fix: `pnpm add ${peerName}@${formatRecommendedPeerSpec(recommendedRange)}`,
        });
        continue;
      }

      const actualSpec = allDeps[peerName];
      const violated = [];
      let hasUnverifiable = false;
      for (const item of constraints) {
        const verdict = evaluatePeerSpec(actualSpec, item.range);
        if (verdict === 'incompatible') {
          violated.push(item);
        } else if (verdict === 'unverifiable') {
          hasUnverifiable = true;
        }
      }

      if (violated.length > 0) {
        const violatedOwners = [...new Set(violated.map(c => c.pkg))].join('、');
        const violatedRanges = [...new Set(violated.map(c => c.range))];
        findings.push({
          level: 'error',
          code: 'KEEL_WRONG_UI_PEER',
          pkg: peerName,
          version: actualSpec,
          message: `Keel ${genLabel} 包（${violatedOwners}）要求 ${peerName} 同时满足 ${violatedRanges.join(' 且 ')}，当前声明为 "${actualSpec}"。`,
          fix: `pnpm add ${peerName}@${formatRecommendedPeerSpec(violatedRanges[violatedRanges.length - 1])}`,
        });
      } else if (hasUnverifiable) {
        findings.push({
          level: 'warn',
          code: 'KEEL_UNVERIFIABLE_PEER_SPEC',
          pkg: peerName,
          version: actualSpec,
          message: `无法离线验证 "${peerName}: ${actualSpec}" 是否满足 ${distinctRanges.join(' 且 ')}（缺少精确 SemVer 证据，请核对 pnpm-lock.yaml 与实际安装版本）。`,
        });
      }
    }
  }

  for (const [name, version] of Object.entries(allDeps)) {
    const retired = findRetiredEntry(name, policy.retiredImports);
    if (!retired) continue;
    const replacementRange = retired.replacement && activePackageRanges[retired.replacement];
    const fix = replacementRange
      ? `pnpm remove ${name} && pnpm add ${retired.replacement}@${replacementRange}`
      : `pnpm remove ${name}`;
    findings.push({
      level: 'error',
      code: 'KEEL_RETIRED_DEPENDENCY',
      pkg: name,
      version,
      message: `v${activePolicy.compatibleMajor || 3} 消费已退役 ${name}。${retired.replacement ? `替换为 ${retired.replacement}。` : ''}`,
      fix,
      migration: `${activeMigration} --dry-run`,
    });
  }
  for (const { filename, source } of files) {
    findings.push(
      ...inspectConsumptionImports(source, filename, { generation: activeGen }).map(finding => ({
        ...finding,
        file: filename,
      }))
    );
  }

  // 3. 重复声明检查（同时出现在 dependencies 和 devDependencies）
  for (const name of Object.keys(deps)) {
    if (Object.prototype.hasOwnProperty.call(devDeps, name)) {
      findings.push({
        level: 'warn',
        code: 'DUPLICATE_DEP_DECLARATION',
        pkg: name,
        version: `${deps[name]} vs ${devDeps[name]}`,
        message: `"${name}" 同时出现在 dependencies 与 devDependencies 中，建议去重。`,
      });
    }
  }

  // 4. 危险浮动版本检查（latest / * / 空范围）
  for (const [name, range] of Object.entries(allDeps)) {
    const normalized = String(range || '').trim();
    if (normalized === '*' || normalized === 'latest' || normalized === 'next' || normalized === '') {
      findings.push({
        level: 'error',
        code: 'UNPINNED_VERSION_RANGE',
        pkg: name,
        version: normalized || '(empty)',
        message: `"${name}" 使用了不可复现的浮动版本 "${normalized || '(empty)'}"，请锁定明确语义化版本范围。`,
      });
    }
  }

  // 5. @keel-ui/* 版本族盘点与 MCP 升级契约检查提醒
  const keelPackages = Object.entries(allDeps)
    .filter(([name]) => name.startsWith('@keel-ui/'))
    .map(([name, range]) => ({ name, range: String(range) }));

  const compEntry = keelPackages.find(p => p.name === '@keel-ui/components');
  if (compEntry) {
    const cleanVer = compEntry.range.replace(/^[\^~>=<\s]+/, '');
    const legacyCssPlugins = Object.keys(allDeps).filter(n => /postcss-prefix|style-isolation|qiankun-css/i.test(n));
    if (legacyCssPlugins.length > 0) {
      findings.push({
        level: 'warn',
        code: 'LEGACY_ISOLATION_PLUGIN_CONFLICT',
        pkg: legacyCssPlugins.join(', '),
        version: compEntry.range,
        message: `检测到旧样式隔离插件 (${legacyCssPlugins.join(', ')})，请在 v3 迁移时移除组件改写与旧隔离配置。`,
      });
    }
    findings.push({
      level: 'info',
      code: 'VERIFY_CONSUMPTION_CONTRACT',
      pkg: '@keel-ui/components',
      version: cleanVer,
      message: `建议调用 @keel-ui/mcp 的 get_consumption_contract({ componentsVersion: "${cleanVer}" }) 核对目标版本的领域包、入口和 peer。`,
    });
  }

  for (const { name, range } of keelPackages) {
    if (/^@keel-ui\/form-(?:core|vue)$/.test(name)) continue;
    const expectedRange = activePackageRanges[name];
    const tuple = parseSemverCore(range);
    if (!expectedRange || !tuple) continue;
    const minStr = activeMinVersions[name];
    const minTuple = minStr ? parseSemverCore(minStr) : [activePolicy.compatibleMajor || 3, 0, 0];
    const upperMajor = activeGen === 'v4' ? 5 : (policy.uiBearingPackages || []).includes(name) ? 4 : 5;
    if (compareCoreTuple(tuple, minTuple) >= 0 && tuple[0] < upperMajor) continue;
    findings.push({
      level: 'warn',
      code: 'KEEL_VERSION_MISMATCH',
      pkg: name,
      version: range,
      message: `当前领域包规格与 v${activePolicy.compatibleMajor || 3} 的安装契约不一致。迁移前请核对目标版本及锁文件。`,
      fix: `pnpm add ${name}@${expectedRange}`,
      migration: `${activeMigration} --dry-run`,
    });
  }

  const foundHeavy = [...policy.heavyPackages, ...HEAVY_RUNTIME_DEPS].filter(name => allDeps[name]);
  if (foundHeavy.length) {
    findings.push({
      level: 'info',
      code: 'KEEL_HEAVY_LAZY_DEPS_PRESENT',
      pkg: foundHeavy.join(', '),
      version: '-',
      message: `检测到重型按需依赖（${foundHeavy.join(', ')}）；使用 --file 扫描入口文件的静态导入。`,
    });
  }

  if (allDeps['@keel-ui/eslint-config']) {
    const redundantEslint = [
      '@eslint/js',
      '@typescript-eslint/parser',
      'eslint-config-prettier',
      'eslint-import-resolver-typescript',
      'eslint-plugin-import-x',
      'eslint-plugin-vue',
      'typescript-eslint',
      'vue-eslint-parser',
    ].filter(name => allDeps[name]);
    if (redundantEslint.length > 0) {
      findings.push({
        level: 'warn',
        code: 'DUPLICATE_ESLINT_PLUGIN_WITH_CONFIG',
        pkg: redundantEslint.join(', '),
        version: allDeps['@keel-ui/eslint-config'],
        message: `已使用 @keel-ui/eslint-config，建议移除重复声明的底层 ESLint 插件（${redundantEslint.join(', ')}）避免版本漂移。`,
      });
    }
  }

  const errorCount = findings.filter(f => f.level === 'error').length;
  const warnCount = findings.filter(f => f.level === 'warn').length;

  return {
    projectName: pkg?.name || '(unnamed)',
    mode,
    uiGeneration: genDecision.generation,
    consumptionMode: genDecision.consumptionMode,
    verdict: errorCount > 0 ? 'ACTION_REQUIRED' : warnCount > 0 ? 'WARNINGS' : 'HEALTHY',
    summary: {
      dependencies: Object.keys(deps).length,
      devDependencies: Object.keys(devDeps).length,
      keelPackagesCount: keelPackages.length,
      errorCount,
      warnCount,
    },
    keelPackages,
    findings,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.pkgPath)) {
    console.error(`未找到 package.json: ${opts.pkgPath}`);
    process.exit(1);
  }
  const pkg = JSON.parse(fs.readFileSync(opts.pkgPath, 'utf8'));
  const files = opts.files.map(filename => ({ filename, source: fs.readFileSync(filename, 'utf8') }));
  const report = diagnosePackageManifest(pkg, opts.mode, files);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `Dependency Doctor [${report.projectName}] (${report.mode}): ${report.verdict} | 错误 ${report.summary.errorCount} / 警告 ${report.summary.warnCount}`
    );
    for (const item of report.findings) {
      console.log(`- [${item.level.toUpperCase()}][${item.code}] ${item.pkg}: ${item.message}`);
      if (item.fix) console.log(`  ${item.fix}`);
      if (item.migration) console.log(`  ${item.migration}`);
    }
  }
  if (report.summary.errorCount > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
