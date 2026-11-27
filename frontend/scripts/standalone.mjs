import { readFile, writeFile } from 'node:fs/promises';
import { URL } from 'node:url';

const dist = new URL('../dist/', import.meta.url);
const entry = await readFile(new URL('index.html', dist), 'utf8');
const script = entry.match(/<script type="module"[^>]* src="([^"]+)"[^>]*><\/script>/);
const stylesheet = entry.match(/<link rel="stylesheet"[^>]* href="([^"]+)"[^>]*>/);

if (!script || !stylesheet) throw new Error('Vite output did not contain the expected script and stylesheet.');

const [javascript, css] = await Promise.all([
  readFile(new URL(script[1].replace(/^\//, ''), dist), 'utf8'),
  readFile(new URL(stylesheet[1].replace(/^\//, ''), dist), 'utf8'),
]);

const html = entry
  .replace(script[0], () => `<script type="module">\n${javascript.replace(/<\/script/gi, '<\\/script')}\n</script>`)
  .replace(stylesheet[0], () => `<style>\n${css}\n</style>`);

await writeFile(new URL('standalone.html', dist), html);
