import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '../packages/src');
const { parse } = createRequire(resolve(root, '../package.json'))('vue/compiler-sfc');

/** 检查业务样式声明，跳过选择器、注释和由主题通道派生的透明色。 */
export function fixedColors(css) {
  const declarations = css.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').match(/:[^;{}]+(?=;|}|$)/g) ?? [];
  return declarations.flatMap(value =>
    value.match(/#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgb|hsl)a?\(\s*\d/gi) ?? []
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/^(?:views|components|layout)[/\\].*\.(?:vue|less|css)$/.test(file) && file !== 'App.vue') continue;
    const source = readFileSync(resolve(root, file), 'utf8');
    const styles = file.endsWith('.vue')
      ? parse(source, { filename: file }).descriptor.styles.map(block => block.content)
      : [source];
    const matches = styles.flatMap(fixedColors);
    if (matches.length) {
      console.error(file, '请使用主题变量替换固定颜色', matches);
      process.exitCode = 1;
    }
  }
}
