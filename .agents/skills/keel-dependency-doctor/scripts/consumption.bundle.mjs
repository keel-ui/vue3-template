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
function inspectConsumptionImports(source, filename, policy2, isEntryFile2, findRetiredEntry2) {
  const findings = [];
  const imports = source.matchAll(
    /^[ \t]*import[ \t]+(?:(type)[ \t]+)?(?:(?:([^'"\r\n{}]*)(\{[^}]*\})?)[ \t\r\n]+from[ \t\r\n]+)?['"]([^'"\r\n]+)['"]/gm
  );
  for (const match of imports) {
    const [, typeOnly, , names, pkg] = match;
    const line = source.slice(0, match.index).split("\n").length;
    const retired = findRetiredEntry2(pkg);
    if (retired) {
      findings.push({
        level: "error",
        code: "KEEL_RETIRED_IMPORT",
        pkg,
        line,
        message: `\u79FB\u9664\u9000\u5F79\u5165\u53E3 ${pkg}\u3002${retired.replacement ? `\u66FF\u6362\u4E3A ${retired.replacement}\u3002` : ""} \u53EF\u6267\u884C\u8FC1\u79FB\u9884\u6F14\uFF1A${policy2.migrationCommand} --dry-run\u3002`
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
var policy = { "defaultImport": "@keel-ui/components", "retiredImports": [{ "path": "@keel-ui/theme", "replacement": "@keel-ui/tokens", "subpaths": true }, { "path": "@keel-ui/components/vite", "replacement": null }, { "path": "@keel-ui/components/monaco", "replacement": "@keel-ui/monaco" }, { "path": "@keel-ui/components/echarts", "replacement": "@keel-ui/echarts" }, { "path": "@keel-ui/components/sheet", "replacement": null }, { "path": "@keel-ui/sheet", "replacement": null, "subpaths": true }, { "path": "@keel-ui/components/table", "replacement": "@keel-ui/table" }, { "path": "@keel-ui/components/formily", "replacement": "@keel-ui/formily" }, { "path": "@keel-ui/components/file-preview", "replacement": "@keel-ui/office-preview", "subpaths": true }, { "path": "@keel-ui/components/lite", "replacement": "@keel-ui/components" }, { "path": "@formily/", "replacement": "@keel-ui/form-core / @keel-ui/form-vue", "subpaths": true }], "migrationCommand": "npx @keel-ui/codemod v2-to-v3", "domainPackages": ["@keel-ui/tokens", "@keel-ui/utils", "@keel-ui/hooks", "@keel-ui/core", "@keel-ui/table", "@keel-ui/formily", "@keel-ui/monaco", "@keel-ui/echarts", "@keel-ui/office-preview"], "engineeringPackages": ["@keel-ui/tsconfig", "@keel-ui/eslint-config", "@keel-ui/vite-config", "@keel-ui/orval-config", "@keel-ui/app-runtime"], "compatibleMajor": 3, "packageRanges": { "@keel-ui/components": "^3.0.0", "@keel-ui/tokens": "^3.0.0", "@keel-ui/utils": "^3.0.0", "@keel-ui/hooks": "^3.0.0", "@keel-ui/core": "^3.0.0", "@keel-ui/table": "^3.0.0", "@keel-ui/formily": "^3.0.0", "@keel-ui/monaco": "^3.0.0", "@keel-ui/echarts": "^3.0.0", "@keel-ui/office-preview": "^3.0.0", "@keel-ui/tsconfig": "^3.0.0", "@keel-ui/eslint-config": "^3.0.0", "@keel-ui/vite-config": "^3.0.0", "@keel-ui/orval-config": "^3.0.0", "@keel-ui/app-runtime": "^3.0.0" }, "heavyPackages": ["@keel-ui/monaco", "@keel-ui/echarts", "@keel-ui/office-preview"], "heavySymbols": { "KEcharts": "@keel-ui/echarts", "KFilePreview": "@keel-ui/office-preview", "KFilePreviewModal": "@keel-ui/office-preview", "KMonaco": "@keel-ui/monaco", "KMonacoDiff": "@keel-ui/monaco" } };
var findRetiredEntry = (source) => import_consumption_policy.default.findRetiredImport(source, policy.retiredImports);
var inspectConsumptionImports2 = (source, filename) => inspectConsumptionImports(source, filename, policy, isEntryFile, findRetiredEntry);
export {
  findHardcodedColors,
  findLegacyTokens,
  findRetiredEntry,
  inspectConsumptionImports2 as inspectConsumptionImports,
  isEntryFile,
  isPrecisionSensitive,
  policy
};
