import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/** 全局样式归 HTML 入口，qiankun 可以内联它，懒路由依旧按 Vite 原生方式加载各自的 CSS。 */
export function createQiankunCssReusePlugin(root: string): Plugin {
  const entry = 'src/styles/entry.css';
  let base: string;
  return {
    name: 'app-entry-stylesheet',
    config() {
      return {
        build: {
          rolldownOptions: {
            input: [resolve(root, 'index.html'), resolve(root, entry)],
          },
        },
      };
    },
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        let file = entry;
        if (bundle) {
          const css = Object.values(bundle).filter(
            asset => asset.type === 'asset' && asset.originalFileNames.includes(entry)
          );
          if (css.length !== 1) throw new Error(`启动样式 ${entry} 应产生唯一 CSS 文件，实际为 ${css.length}`);
          file = css[0].fileName;
          for (const chunk of Object.values(bundle)) {
            if (chunk.type === 'chunk' && chunk.viteMetadata?.importedCss.has(file)) {
              throw new Error(`启动样式被 ${chunk.fileName} 再次导入，请只通过 HTML 加载 ${entry}`);
            }
          }
        }
        return [{ tag: 'link', attrs: { rel: 'stylesheet', href: `${base}${file}` }, injectTo: 'head' }];
      },
    },
  };
}
