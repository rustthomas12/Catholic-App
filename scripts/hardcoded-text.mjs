// Finds English text typed straight into screens (skips t(...) strings).
//   node scripts/hardcoded-text.mjs [--list] [files...]
import fs from 'node:fs'
import { parse } from '@babel/parser'
import _traverse from '@babel/traverse'
const traverse = _traverse.default ?? _traverse
const list = process.argv.includes('--list')
const files = process.argv.slice(2).filter(a => !a.startsWith('--'))
const ATTRS = new Set(['placeholder', 'aria-label', 'title', 'alt', 'label', 'message', 'confirmLabel', 'busyLabel', 'description', 'subtitle', 'hint', 'body'])
let total = 0
for (const f of files) {
  const ast = parse(fs.readFileSync(f, 'utf8'), { sourceType: 'module', plugins: ['jsx'] })
  const out = []
  const add = (n, s) => { s = s.replace(/\s+/g, ' ').trim(); if (/[A-Za-z]{2}/.test(s)) out.push(`${n.loc.start.line}: ${s}`) }
  traverse(ast, {
    JSXText(p) { add(p.node, p.node.value) },
    JSXAttribute(p) { if (ATTRS.has(p.node.name.name) && p.node.value?.type === 'StringLiteral') add(p.node, p.node.value.value) },
    CallExpression(p) { const c = p.node.callee; if (c.type === 'MemberExpression' && c.object.name === 'toast') for (const a of p.node.arguments) if (a.type === 'StringLiteral' || a.type === 'TemplateLiteral') add(a, a.type === 'StringLiteral' ? a.value : a.quasis.map(q => q.value.raw).join('{}')) },
    StringLiteral(p) { if (/^[A-Z][a-z']+ .*[a-z]/.test(p.node.value) && !p.findParent(x => x.isCallExpression() || x.isJSXAttribute())) add(p.node, '~' + p.node.value) },
  })
  total += out.length
  if (out.length) console.log(`${String(out.length).padStart(4)} ${f}`)
  if (list) for (const o of out) console.log('      ' + o)
}
console.log(total)
