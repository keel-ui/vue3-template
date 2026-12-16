import { relative } from 'node:path';
import type { Plugin } from 'vite';

/** 仅记录实际模块归属，避免把词典中的 monaco、sheet 等普通文案误判为重引擎。 */
const heavyPackage =
  /\/node_modules\/(@keel-ui\/(?:monaco|echarts|sheet|office-preview)|monaco-editor|echarts|@univerjs\/[^/]+|@vue-office\/[^/]+|docx-preview|pdfjs-dist|@aiden0z\/pptx-renderer)(?:\/|$)/;

/** 在公开产物图中保留源码与输出对应关系，匿名共享块同样可以按源码计入页面预算。 */
export function createBundleGraphPlugin(): Plugin {
  let root: string;
  return {
    name: 'app-bundle-graph',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    generateBundle(_options, bundle) {
      const sources: Record<string, string[]> = {};
      const engines: Record<string, string[]> = {};
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        const packages = new Set<string>();
        for (const id of chunk.moduleIds) {
          const path = id.split('?')[0].replaceAll('\\', '/');
          const engine = heavyPackage.exec(path)?.[1];
          if (engine) packages.add(engine);
          const source = relative(root, path).replaceAll('\\', '/');
          if (!source.startsWith('src/') || id.includes('?')) continue;
          (sources[source] ??= []).push(chunk.fileName);
        }
        engines[chunk.fileName] = [...packages].sort();
      }
      this.emitFile({
        type: 'asset',
        fileName: '.vite/module-graph.json',
        source: JSON.stringify({ sources, engines }),
      });
    },
  };
}
