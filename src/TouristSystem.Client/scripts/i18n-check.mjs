#!/usr/bin/env node
/**
 * i18n audit — run with:  npm run i18n:check
 *
 * 1. Every language dictionary has exactly the same keys as English (en.ts).
 * 2. No translation is empty.
 * 3. Every static key used in the code — t('a.b'), tp('a.b', n), labelKey: 'a.b', titleKey: ... — exists.
 * 4. Every content.ts language has the same content keys.
 * 5. Lists visible hardcoded text left in JSX (text between tags and placeholder/title/alt/aria-label).
 * Exit code 1 when 1–4 fail, so it can run in CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localeDir = path.join(root, 'src/app/locale');
const tmp = fs.mkdtempSync(path.join(root, 'node_modules', '.i18n-check-'));

async function loadTs(file) {
  const out = path.join(tmp, path.basename(file).replace(/\.ts$/, '.mjs'));
  const source = fs.readFileSync(file, 'utf8').replace(/from '\.\/(\w+)'/g, "from './$1.mjs'");
  fs.writeFileSync(out, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return import(pathToFileURL(out).href);
}

const flat = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));

let errors = 0;
const fail = (msg) => { errors++; console.error('  ✗ ' + msg); };

try {
  await loadTs(path.join(localeDir, 'types.ts'));
  const dictionaries = {};
  for (const lang of ['en', 'ru', 'tj', 'ar']) dictionaries[lang] = new Map(flat((await loadTs(path.join(localeDir, `${lang}.ts`)))[lang]));
  const { contentTranslations } = await loadTs(path.join(localeDir, 'content.ts'));

  console.log('1–2. Dictionary parity');
  const enKeys = [...dictionaries.en.keys()];
  for (const lang of ['ru', 'tj', 'ar']) {
    for (const key of enKeys) if (!dictionaries[lang].has(key)) fail(`${lang}: missing "${key}"`);
    for (const key of dictionaries[lang].keys()) if (!dictionaries.en.has(key)) fail(`${lang}: extra "${key}"`);
  }
  for (const [lang, dict] of Object.entries(dictionaries)) for (const [k, v] of dict) if (!String(v).trim()) fail(`${lang}: empty "${k}"`);
  console.log(`   ${enKeys.length} keys × 4 languages`);

  console.log('3. Keys used in code');
  const files = [];
  (function walk(dir) {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) { if (!p.includes(`${path.sep}locale`)) walk(p); }
      else if (/\.tsx?$/.test(f) && !f.endsWith('.d.ts')) files.push(p);
    }
  })(path.join(root, 'src'));

  const pluralBases = new Set(enKeys.filter((k) => /_(zero|one|two|few|many|other)$/.test(k)).map((k) => k.replace(/_(zero|one|two|few|many|other)$/, '')));
  const used = new Map();
  const remember = (key, file) => { if (!used.has(key)) used.set(key, path.relative(root, file)); };
  const hardcoded = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const m of source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').matchAll(/\b(?:t|tp|translate)\(\s*['"]([a-zA-Z][\w.]*)['"]/g)) remember(m[1], file);
    for (const m of source.matchAll(/\b\w*Key:\s*['"]([a-z]\w*\.[\w.]+)['"]/g)) remember(m[1], file);
    for (const m of source.matchAll(/\baddNotification\(\s*['"]([\w.]+)['"],\s*['"]([\w.]+)['"]/g)) { remember(m[1], file); remember(m[2], file); }

    if (file.endsWith('.tsx')) {
      const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node) => {
        if (ts.isJsxText(node)) {
          const text = node.getText().replace(/\s+/g, ' ').trim();
          if (/[A-Za-zА-Яа-яӣӯҳқҷғ]{3,}/.test(text)) hardcoded.push(`${path.relative(root, file)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}  "${text.slice(0, 60)}"`);
        } else if (ts.isJsxAttribute(node) && /^(placeholder|title|alt|aria-label)$/.test(node.name.getText()) && node.initializer && ts.isStringLiteral(node.initializer)) {
          const text = node.initializer.text;
          if (/[A-Za-zА-Яа-я]{3,} [A-Za-zА-Яа-я]{2,}/.test(text)) hardcoded.push(`${path.relative(root, file)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}  ${node.name.getText()}="${text}"`);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
  }
  const contentKeySet = new Set(Object.values(contentTranslations).flatMap((m) => Object.keys(m)));
  for (const [key, file] of used) {
    // t('Dushanbe') is a database text looked up in content.ts
    if (!dictionaries.en.has(key) && !pluralBases.has(key) && !contentKeySet.has(key)) fail(`"${key}" used in ${file} does not exist`);
  }
  console.log(`   ${used.size} static keys checked`);

  console.log('4. Content translations');
  const contentKeys = new Set(Object.values(contentTranslations).flatMap((m) => Object.keys(m)));
  for (const [lang, map] of Object.entries(contentTranslations)) for (const key of contentKeys) if (!map[key]?.trim()) fail(`content ${lang}: missing "${key}"`);
  console.log(`   ${contentKeys.size} texts × ${Object.keys(contentTranslations).length} languages`);

  console.log('5. Visible hardcoded text (review; brand names and examples are allowed)');
  if (hardcoded.length === 0) console.log('   none');
  else hardcoded.forEach((h) => console.log('   • ' + h));
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp folder cleanup is best-effort */ }
}

if (errors) {
  console.error(`\n${errors} problem(s) found.`);
  process.exit(1);
}
console.log('\nAll translation checks passed.');
