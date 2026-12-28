// 由 Contract IR 与 MCP 消费策略自动生成。执行 pnpm generate:skill-contract 更新。
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// packages/mcp/lib/consumption-policy.js
var require_consumption_policy = __commonJS({
  "packages/mcp/lib/consumption-policy.js"(exports, module) {
    "use strict";
    function findRetiredImport(source, retiredImports = []) {
      return retiredImports.find(
        ({ path, subpaths }) => source === path || subpaths && source.startsWith(path.endsWith("/") ? path : `${path}/`)
      );
    }
    function isEntryFile2(filename = "") {
      return /(?:^|[/\\])(?:main\.[cm]?[jt]sx?|app\.vue|(?:layouts?|stores?)(?:[/\\]|\.[jt]sx?$))/i.test(filename);
    }
    function findLegacyTokens2(source) {
      return source.matchAll(/--yss-[\w-]+/gi);
    }
    function findHardcodedColors2(source) {
      return source.matchAll(/#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})\b|\brgba?\([^\n;)]*\)/gi);
    }
    function isPrecisionSensitive2(name) {
      return /(?:^id$|Id$|_id$|(?:amount|balance|price|quantity|money|marketValue|金额|数量)$)/i.test(name);
    }
    module.exports = { findRetiredImport, isEntryFile: isEntryFile2, findLegacyTokens: findLegacyTokens2, findHardcodedColors: findHardcodedColors2, isPrecisionSensitive: isPrecisionSensitive2 };
  }
});

// keel-skill-consumption-policy.mjs
var import_consumption_policy = __toESM(require_consumption_policy(), 1);

// scripts/skills/skill-consumption-checks.mjs
function resolveManifestGenerationPolicy(allDeps = {}, policy2 = {}) {
  const verifiedSet = new Set(policy2.verifiedV4Candidates || ["4.0.0-alpha.0", "4.0.0-rc.0"]);
  const uiBearing = new Set(
    policy2.uiBearingPackages || [
      "@keel-ui/components",
      "@keel-ui/core",
      "@keel-ui/table",
      "@keel-ui/formily",
      "@keel-ui/monaco",
      "@keel-ui/echarts",
      "@keel-ui/office-preview",
      "@keel-ui/ui-spec"
    ]
  );
  let sawV3UiPkg = false;
  let sawV4UiPkg = false;
  let unverifiedPrerelease = null;
  let unknownHigherVersion = null;
  const hasMeta = Boolean(allDeps[policy2.defaultImport || "@keel-ui/components"]);
  let hasDomainPkg = false;
  for (const [name, rawSpec] of Object.entries(allDeps)) {
    if (!name.startsWith("@keel-ui/")) continue;
    if (name !== (policy2.defaultImport || "@keel-ui/components") && (policy2.domainPackages || []).includes(name)) {
      hasDomainPkg = true;
    }
    if (!uiBearing.has(name)) continue;
    const rawTrimmed = String(rawSpec || "").trim();
    const aliasMatch = /^npm:(?:@[^/@]+\/)?[^@]+@(.+)$/i.exec(rawTrimmed);
    const spec = aliasMatch ? aliasMatch[1].trim() : rawTrimmed;
    const match = /^(?:workspace:)?[\^~>=v\s]*(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/.exec(spec);
    if (!match) continue;
    const ver = match[1];
    const major = Number(ver.split(".")[0]);
    const isPre = ver.includes("-");
    if (major >= 5) {
      unknownHigherVersion = { pkg: name, version: ver };
    } else if (major === 4) {
      if (isPre && !verifiedSet.has(ver)) {
        unverifiedPrerelease = { pkg: name, version: ver };
      }
      sawV4UiPkg = true;
    } else if (major === 3) {
      sawV3UiPkg = true;
    }
  }
  const hasLegacyBase = Boolean(allDeps["ant-design-vue"] || allDeps["@ant-design/icons-vue"]);
  const hasNextBase = Boolean(allDeps["antdv-next"] || allDeps["@antdv-next/icons"]);
  const consumptionMode = hasMeta ? "meta" : hasDomainPkg ? "domain-only" : "none";
  if (unknownHigherVersion) {
    return {
      status: "unknown-higher-version",
      generation: null,
      consumptionMode,
      unknownHigherVersion,
      activePolicy: policy2.generations?.v4 || policy2
    };
  }
  if (unverifiedPrerelease) {
    return {
      status: "unverified-prerelease",
      generation: "v4",
      consumptionMode,
      unverifiedPrerelease,
      activePolicy: policy2.generations?.v4 || policy2
    };
  }
  if (sawV3UiPkg && sawV4UiPkg || hasLegacyBase && hasNextBase) {
    return {
      status: "mixed",
      generation: "mixed",
      consumptionMode,
      activePolicy: policy2.generations?.v4 || policy2
    };
  }
  if (sawV4UiPkg || !sawV3UiPkg && hasNextBase) {
    return {
      status: "verified",
      generation: "v4",
      consumptionMode,
      activePolicy: policy2.generations?.v4 || policy2
    };
  }
  if (sawV3UiPkg || hasLegacyBase) {
    return {
      status: "verified",
      generation: "v3",
      consumptionMode,
      activePolicy: policy2.generations?.v3 || policy2
    };
  }
  return {
    status: "unknown",
    generation: "unknown",
    consumptionMode,
    activePolicy: policy2.generations?.v3 || policy2
  };
}
function inspectConsumptionImports(source, filename, policy2, isEntryFile2, findRetiredEntry2, options = {}) {
  const findings = [];
  const generation = options.generation || "v3";
  const genRetiredList = generation === "v4" && policy2.generations?.v4?.retiredImports ? policy2.generations.v4.retiredImports : policy2.retiredImports;
  const activeMigrationCmd = (generation === "v4" ? policy2.generations?.v4?.migrationCommand : policy2.generations?.v3?.migrationCommand) || policy2.migrationCommand;
  const imports = source.matchAll(
    /^[ \t]*import[ \t]+(?:(type)[ \t]+)?(?:(?:([^'"\r\n{}]*)(\{[^}]*\})?)[ \t\r\n]+from[ \t\r\n]+)?['"]([^'"\r\n]+)['"]/gm
  );
  for (const match of imports) {
    const [, typeOnly, , names, pkg] = match;
    const line = source.slice(0, match.index).split("\n").length;
    const retired = findRetiredEntry2(pkg, genRetiredList);
    if (retired) {
      const isV4Cross = generation === "v4" && (pkg === "ant-design-vue" || pkg.startsWith("ant-design-vue/") || pkg === "@ant-design/icons-vue" || pkg.startsWith("@ant-design/icons-vue/"));
      findings.push({
        level: "error",
        code: isV4Cross ? "KEEL_CROSS_GEN_IMPORT" : "KEEL_RETIRED_IMPORT",
        pkg,
        line,
        message: `\u79FB\u9664\u9000\u5F79\u6216\u8DE8\u4EE3\u5165\u53E3 ${pkg}\u3002${retired.replacement ? `\u66FF\u6362\u4E3A ${retired.replacement}\u3002` : ""} \u53EF\u6267\u884C\u8FC1\u79FB\u9884\u6F14\uFF1A${activeMigrationCmd} --dry-run\u3002`
      });
    } else if (generation === "v3" && (pkg === "antdv-next" || pkg.startsWith("antdv-next/") || pkg.startsWith("@antdv-next/"))) {
      findings.push({
        level: "error",
        code: "KEEL_CROSS_GEN_IMPORT",
        pkg,
        line,
        message: `v3 \u5DE5\u7A0B\u7981\u6B62\u8DE8\u4EE3\u6DF7\u5F15 ${pkg}\uFF0C\u8BF7\u4FDD\u6301 ant-design-vue \u6216\u6574\u7EC4\u8FC1\u79FB\u81F3 v4\u3002`
      });
    }
    if (pkg === policy2.defaultImport && names) {
      for (const name of names.slice(1, -1).split(",").map((part) => part.trim().split(/\s+/).at(0))) {
        const target = policy2.heavySymbols[name];
        if (!target) continue;
        findings.push({
          level: "error",
          code: "KEEL_HEAVY_META_IMPORT",
          pkg,
          line,
          message: `${name} \u7531 ${target} \u63D0\u4F9B\u3002\u6267\u884C pnpm add ${target}\uFF0C\u5E76\u6539\u4E3A\u4ECE\u8BE5\u5305\u6309\u9700\u5BFC\u5165\u3002`
        });
      }
    }
    if (!typeOnly && isEntryFile2(filename) && policy2.heavyPackages.some((name) => pkg === name || pkg.startsWith(name + "/"))) {
      findings.push({
        level: "error",
        code: "KEEL_HEAVY_ENTRY_IMPORT",
        pkg,
        line,
        message: `\u9996\u5C4F\u5165\u53E3\u907F\u514D\u9759\u6001\u5BFC\u5165 ${pkg}\uFF0C\u5C06\u7EC4\u4EF6\u53CA\u6837\u5F0F\u8FC1\u5165\u4E1A\u52A1\u5F02\u6B65\u8DEF\u7531\u3002`
      });
    }
  }
  return findings;
}

// keel-skill-consumption-policy.mjs
var { isEntryFile, findLegacyTokens, findHardcodedColors, isPrecisionSensitive } = import_consumption_policy.default;
var policy = { "defaultImport": "@keel-ui/components", "retiredImports": [{ "path": "@keel-ui/theme", "replacement": "@keel-ui/tokens", "subpaths": true }, { "path": "@keel-ui/components/vite", "replacement": null }, { "path": "@keel-ui/components/monaco", "replacement": "@keel-ui/monaco" }, { "path": "@keel-ui/components/echarts", "replacement": "@keel-ui/echarts" }, { "path": "@keel-ui/components/sheet", "replacement": null }, { "path": "@keel-ui/sheet", "replacement": null, "subpaths": true }, { "path": "@keel-ui/components/table", "replacement": "@keel-ui/table" }, { "path": "@keel-ui/components/formily", "replacement": "@keel-ui/formily" }, { "path": "@keel-ui/components/file-preview", "replacement": "@keel-ui/office-preview", "subpaths": true }, { "path": "@keel-ui/components/lite", "replacement": "@keel-ui/components" }, { "path": "@formily/", "replacement": "@keel-ui/form-core / @keel-ui/form-vue", "subpaths": true }], "migrationCommand": "npx @keel-ui/codemod v2-to-v3", "domainPackages": ["@keel-ui/tokens", "@keel-ui/utils", "@keel-ui/hooks", "@keel-ui/core", "@keel-ui/table", "@keel-ui/formily", "@keel-ui/monaco", "@keel-ui/echarts", "@keel-ui/office-preview"], "engineeringPackages": ["@keel-ui/tsconfig", "@keel-ui/eslint-config", "@keel-ui/vite-config", "@keel-ui/orval-config", "@keel-ui/app-runtime"], "compatibleMajor": 3, "packageRanges": { "@keel-ui/components": "^3.0.0", "@keel-ui/tokens": "^3.0.0", "@keel-ui/utils": "^3.0.0", "@keel-ui/hooks": "^3.0.0", "@keel-ui/core": "^3.0.0", "@keel-ui/table": "^3.0.0", "@keel-ui/formily": "^3.0.0", "@keel-ui/monaco": "^3.0.0", "@keel-ui/echarts": "^3.0.0", "@keel-ui/office-preview": "^3.0.0", "@keel-ui/tsconfig": "^3.0.0", "@keel-ui/eslint-config": "^3.0.0", "@keel-ui/vite-config": "^3.0.0", "@keel-ui/orval-config": "^3.0.0", "@keel-ui/app-runtime": "^3.0.0" }, "heavyPackages": ["@keel-ui/monaco", "@keel-ui/echarts", "@keel-ui/office-preview"], "heavySymbols": { "KEcharts": "@keel-ui/echarts", "KFilePreview": "@keel-ui/office-preview", "KFilePreviewModal": "@keel-ui/office-preview", "KMonaco": "@keel-ui/monaco", "KMonacoDiff": "@keel-ui/monaco" }, "capabilityPackages": ["@keel-ui/ui-spec"], "verifiedV4Candidates": ["4.0.0-alpha.0", "4.0.0-rc.0"], "v4RetiredImports": [{ "path": "ant-design-vue", "replacement": "antdv-next", "subpaths": true }, { "path": "@ant-design/icons-vue", "replacement": "@antdv-next/icons", "subpaths": true }, { "path": "antdv-next/es/", "replacement": "antdv-next", "subpaths": true }, { "path": "antdv-next/lib/", "replacement": "antdv-next", "subpaths": true }, { "path": "antdv-next/dist/", "replacement": "@keel-ui/tokens/tokens.css", "subpaths": true }, { "path": "@antdv-next/icons/", "replacement": "@antdv-next/icons", "subpaths": true }], "uiBearingPackages": ["@keel-ui/components", "@keel-ui/core", "@keel-ui/table", "@keel-ui/formily", "@keel-ui/monaco", "@keel-ui/echarts", "@keel-ui/office-preview", "@keel-ui/ui-spec"], "uiNeutralPackages": ["@keel-ui/tokens", "@keel-ui/utils", "@keel-ui/hooks", "@keel-ui/tsconfig", "@keel-ui/eslint-config", "@keel-ui/vite-config", "@keel-ui/orval-config", "@keel-ui/app-runtime"], "generations": { "v3": { "generation": "v3", "compatibleMajor": 3, "uiLibrary": "ant-design-vue", "uiRange": "^4.0.7", "iconLibrary": "@ant-design/icons-vue", "iconRange": "^7.0.0", "vueMinVersion": "3.3.0", "dayjsRange": "^1.11.0", "forbiddenLibraries": ["antdv-next", "@antdv-next/icons"], "migrationCommand": "npx @keel-ui/codemod v2-to-v3", "retiredImports": [{ "path": "@keel-ui/theme", "replacement": "@keel-ui/tokens", "subpaths": true }, { "path": "@keel-ui/components/vite", "replacement": null }, { "path": "@keel-ui/components/monaco", "replacement": "@keel-ui/monaco" }, { "path": "@keel-ui/components/echarts", "replacement": "@keel-ui/echarts" }, { "path": "@keel-ui/components/sheet", "replacement": null }, { "path": "@keel-ui/sheet", "replacement": null, "subpaths": true }, { "path": "@keel-ui/components/table", "replacement": "@keel-ui/table" }, { "path": "@keel-ui/components/formily", "replacement": "@keel-ui/formily" }, { "path": "@keel-ui/components/file-preview", "replacement": "@keel-ui/office-preview", "subpaths": true }, { "path": "@keel-ui/components/lite", "replacement": "@keel-ui/components" }, { "path": "@formily/", "replacement": "@keel-ui/form-core / @keel-ui/form-vue", "subpaths": true }], "minVersions": { "@keel-ui/components": "3.0.0", "@keel-ui/tokens": "3.0.0", "@keel-ui/utils": "3.0.0", "@keel-ui/hooks": "3.0.0", "@keel-ui/core": "3.0.0", "@keel-ui/table": "3.0.0", "@keel-ui/formily": "3.0.0", "@keel-ui/monaco": "3.0.0", "@keel-ui/echarts": "3.0.0", "@keel-ui/office-preview": "3.0.0", "@keel-ui/tsconfig": "3.0.0", "@keel-ui/eslint-config": "3.0.0", "@keel-ui/vite-config": "3.0.0", "@keel-ui/orval-config": "3.0.0", "@keel-ui/app-runtime": "3.0.0", "@keel-ui/ui-spec": "3.0.0" }, "packageRanges": { "@keel-ui/components": "^3.0.0", "@keel-ui/tokens": "^3.0.0", "@keel-ui/utils": "^3.0.0", "@keel-ui/hooks": "^3.0.0", "@keel-ui/core": "^3.0.0", "@keel-ui/table": "^3.0.0", "@keel-ui/formily": "^3.0.0", "@keel-ui/monaco": "^3.0.0", "@keel-ui/echarts": "^3.0.0", "@keel-ui/office-preview": "^3.0.0", "@keel-ui/tsconfig": "^3.0.0", "@keel-ui/eslint-config": "^3.0.0", "@keel-ui/vite-config": "^3.0.0", "@keel-ui/orval-config": "^3.0.0", "@keel-ui/app-runtime": "^3.0.0", "@keel-ui/ui-spec": "^3.0.0" }, "requiredPeersByPackage": { "@keel-ui/components": { "ant-design-vue": "^4.0.7", "dayjs": ">=1.11.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/hooks": { "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/core": { "ant-design-vue": "^4.0.7", "dayjs": ">=1.11.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/table": { "ant-design-vue": "^4.0.7", "dayjs": ">=1.11.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/formily": { "ant-design-vue": "^4.0.7", "dayjs": ">=1.11.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/monaco": { "ant-design-vue": "^4.0.7", "dayjs": ">=1.11.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/echarts": { "ant-design-vue": "^4.0.7", "dayjs": ">=1.11.0", "echarts": "^6.0.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/office-preview": { "vue": ">=3.3.0" }, "@keel-ui/tsconfig": { "typescript": "^5.5.0 || ^6.0.0" }, "@keel-ui/eslint-config": { "eslint": "^10.0.0", "typescript": "^5.5.0 || ^6.0.0" }, "@keel-ui/vite-config": { "@vitejs/plugin-vue": "^6.0.0", "typescript": "^5.5.0 || ^6.0.0", "vite": "^8.0.0" }, "@keel-ui/orval-config": { "orval": "^8.0.0" }, "@keel-ui/app-runtime": { "pinia": "^2.2.0 || ^3.0.0 || ^4.0.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" } } }, "v4": { "generation": "v4", "compatibleMajor": 4, "uiLibrary": "antdv-next", "uiRange": "^1.8.7", "iconLibrary": "@antdv-next/icons", "iconRange": "^1.1.2", "vueMinVersion": "3.5.0", "dayjsRange": "^1.11.23", "forbiddenLibraries": ["ant-design-vue", "@ant-design/icons-vue"], "migrationCommand": "npx @keel-ui/codemod v3-to-v4", "retiredImports": [{ "path": "@keel-ui/theme", "replacement": "@keel-ui/tokens", "subpaths": true }, { "path": "@keel-ui/components/vite", "replacement": null }, { "path": "@keel-ui/components/monaco", "replacement": "@keel-ui/monaco" }, { "path": "@keel-ui/components/echarts", "replacement": "@keel-ui/echarts" }, { "path": "@keel-ui/components/sheet", "replacement": null }, { "path": "@keel-ui/sheet", "replacement": null, "subpaths": true }, { "path": "@keel-ui/components/table", "replacement": "@keel-ui/table" }, { "path": "@keel-ui/components/formily", "replacement": "@keel-ui/formily" }, { "path": "@keel-ui/components/file-preview", "replacement": "@keel-ui/office-preview", "subpaths": true }, { "path": "@keel-ui/components/lite", "replacement": "@keel-ui/components" }, { "path": "@formily/", "replacement": "@keel-ui/form-core / @keel-ui/form-vue", "subpaths": true }, { "path": "ant-design-vue", "replacement": "antdv-next", "subpaths": true }, { "path": "@ant-design/icons-vue", "replacement": "@antdv-next/icons", "subpaths": true }, { "path": "antdv-next/es/", "replacement": "antdv-next", "subpaths": true }, { "path": "antdv-next/lib/", "replacement": "antdv-next", "subpaths": true }, { "path": "antdv-next/dist/", "replacement": "@keel-ui/tokens/tokens.css", "subpaths": true }, { "path": "@antdv-next/icons/", "replacement": "@antdv-next/icons", "subpaths": true }], "minVersions": { "@keel-ui/components": "4.0.0", "@keel-ui/tokens": "3.3.0", "@keel-ui/utils": "3.0.0", "@keel-ui/hooks": "3.3.0", "@keel-ui/core": "4.0.0", "@keel-ui/table": "4.0.0", "@keel-ui/formily": "4.0.0", "@keel-ui/monaco": "4.0.0", "@keel-ui/echarts": "4.0.0", "@keel-ui/office-preview": "4.0.0", "@keel-ui/tsconfig": "4.0.0", "@keel-ui/eslint-config": "4.0.0", "@keel-ui/vite-config": "4.0.0", "@keel-ui/orval-config": "4.0.0", "@keel-ui/app-runtime": "3.1.0", "@keel-ui/ui-spec": "4.0.0" }, "packageRanges": { "@keel-ui/components": "^4.0.0", "@keel-ui/tokens": "^3.3.0", "@keel-ui/utils": "^3.0.0", "@keel-ui/hooks": "^3.3.0", "@keel-ui/core": "^4.0.0", "@keel-ui/table": "^4.0.0", "@keel-ui/formily": "^4.0.0", "@keel-ui/monaco": "^4.0.0", "@keel-ui/echarts": "^4.0.0", "@keel-ui/office-preview": "^4.0.0", "@keel-ui/tsconfig": "^4.0.0", "@keel-ui/eslint-config": "^4.0.0", "@keel-ui/vite-config": "^4.0.0", "@keel-ui/orval-config": "^4.0.0", "@keel-ui/app-runtime": "^3.1.0", "@keel-ui/ui-spec": "^4.0.0" }, "requiredPeersByPackage": { "@keel-ui/components": { "antdv-next": "^1.8.7", "dayjs": ">=1.11.23", "vue": ">=3.5.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/hooks": { "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/core": { "antdv-next": "^1.8.7", "dayjs": ">=1.11.23", "vue": ">=3.5.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/table": { "antdv-next": "^1.8.7", "dayjs": ">=1.11.23", "vue": ">=3.5.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/formily": { "antdv-next": "^1.8.7", "dayjs": ">=1.11.23", "vue": ">=3.5.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/monaco": { "antdv-next": "^1.8.7", "dayjs": ">=1.11.23", "vue": ">=3.5.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/echarts": { "antdv-next": "^1.8.7", "dayjs": ">=1.11.23", "echarts": "^6.0.0", "vue": ">=3.5.0", "vue-router": "^4.0.0 || ^5.0.0" }, "@keel-ui/office-preview": { "antdv-next": "^1.8.7", "vue": ">=3.5.0" }, "@keel-ui/tsconfig": { "typescript": "^5.5.0 || ^6.0.0" }, "@keel-ui/eslint-config": { "eslint": "^10.0.0", "typescript": "^5.5.0 || ^6.0.0" }, "@keel-ui/vite-config": { "@vitejs/plugin-vue": "^6.0.0", "typescript": "^5.5.0 || ^6.0.0", "vite": "^8.0.0" }, "@keel-ui/orval-config": { "orval": "^8.0.0" }, "@keel-ui/app-runtime": { "pinia": "^2.2.0 || ^3.0.0 || ^4.0.0", "vue": ">=3.3.0", "vue-router": "^4.0.0 || ^5.0.0" } } } } };
var findRetiredEntry = (source, list = policy.retiredImports) => import_consumption_policy.default.findRetiredImport(source, list);
var resolveManifestGenerationPolicy2 = (deps) => resolveManifestGenerationPolicy(deps, policy);
var inspectConsumptionImports2 = (source, filename, options = {}) => inspectConsumptionImports(source, filename, policy, isEntryFile, findRetiredEntry, options);
export {
  findHardcodedColors,
  findLegacyTokens,
  findRetiredEntry,
  inspectConsumptionImports2 as inspectConsumptionImports,
  isEntryFile,
  isPrecisionSensitive,
  policy,
  resolveManifestGenerationPolicy2 as resolveManifestGenerationPolicy
};
