// Computes WCAG contrast ratios for the semantic token pairs in src/styles/tokens.css.
// Usage: node scripts/contrast.mjs   (exit code 1 if any text pair is below 4.5:1)
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const blocks = { light: css.split(":root[data-theme='dark']")[0], dark: css.split(":root[data-theme='dark']")[1] };
const parse = (text) => Object.fromEntries([...text.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const base = parse(blocks.light);
const themes = { light: base, dark: { ...base, ...parse(blocks.dark) } };

function resolve(vars, value, depth = 0) {
  const m = /^var\((--[\w-]+)\)$/.exec(value);
  return m && depth < 10 ? resolve(vars, vars[m[1]], depth + 1) : value;
}
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const pairs = [
  ['text on bg', '--text', '--bg'], ['text on surface', '--text', '--surface'], ['muted text on surface', '--text-muted', '--surface'],
  ['muted text on bg', '--text-muted', '--bg'], ['muted text on surface-2', '--text-muted', '--surface-2'], ['text on surface-2', '--text', '--surface-2'],
  ['button label on brand', '--on-brand', '--brand'], ['button label on brand hover', '--on-brand', '--brand-hover'],
  ['link on surface', '--link', '--surface'], ['link on bg', '--link', '--bg'], ['link on brand-soft', '--link', '--brand-soft'],
  ['danger button label', '--on-danger', '--danger'], ['badge success', '--success-fg', '--success-bg'], ['badge warning', '--warning-fg', '--warning-bg'],
  ['badge danger', '--danger-fg', '--danger-bg'], ['badge info', '--info-fg', '--info-bg'], ['badge neutral', '--neutral-fg', '--neutral-bg'],
  ['danger text on surface', '--danger-fg', '--surface'], ['count badge', '--on-danger', '--danger'],
];
const nonText = [['focus ring on surface', '--focus', '--surface'], ['focus ring on bg', '--focus', '--bg'], ['input border on surface', '--border', '--surface']];

let failed = false;
for (const [name, vars] of Object.entries(themes)) {
  console.log(`\n${name} theme`);
  const get = (k) => resolve(vars, vars[k]);
  for (const [label, fg, bg] of pairs) {
    const r = ratio(get(fg), get(bg));
    const ok = r >= 4.5;
    failed ||= !ok;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  ${label}`);
  }
  for (const [label, fg, bg] of nonText) {
    const r = ratio(get(fg), get(bg));
    const ok = r >= 3;
    failed ||= !ok;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  ${label} (non-text, needs 3:1)`);
  }
}
process.exit(failed ? 1 : 0);
