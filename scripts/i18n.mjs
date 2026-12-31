// The app's text (src/i18n). `npm run i18n`:
//  1. lists every English string in the code into src/i18n/en.json, the file to translate from
//  2. fails on text in the code that isn't wrapped in tr() / trn()
//  3. fails on a translation in de.json / fr.json that is missing, no longer used, or whose
//     {placeholders}, numbers or HTTP codes differ from the English.
// English is the source of truth: an edited English string is a new key, so its old
// translations show up here as unused and the new one as missing.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'src')
const DIR = path.join(SRC, 'i18n')
const LANGS = ['de', 'fr']

// Text that stays as it is: names, units and codes.
const KEEP = new Set(['Still Sands', 'Pattern Hub', 'duneweaver.com', 'mm', 'mpos_mm', 'pulloff_mm', 'positive_direction', 'Dune Weaver', 'Abc', 'true', 'false', 'HH:MM', 'RRGGBB', 'DW Pro', 'DW Mini Pro', 'DW Gold'])
// English on purpose: release notes, the demo table's data, LED palettes, WLED's own effects.
const SKIP = /i18n[\\/]|wledfx|ledPalettes|appChangelog|demoBoard|sandText|\.d\.ts$/
const TEXT_PROPS = /^(title|label|placeholder|accessibilityLabel|accessibilityHint|text|hint|detail|note|emptyText|desc)$/

const keys = new Map() // key -> value for en.json
const problems = []
const add = (key, value = key.split('||')[0]) => !key || keys.has(key) || keys.set(key, value)
/** The literal texts an argument can be: 'a', cond ? 'a' : 'b', x ?? 'a'. */
const literals = (n) =>
  !n ? []
  : ts.isStringLiteralLike(n) ? [n.text]
  : ts.isConditionalExpression(n) ? [...literals(n.whenTrue), ...literals(n.whenFalse)]
  : ts.isParenthesizedExpression(n) ? literals(n.expression)
  : ts.isBinaryExpression(n) ? [...literals(n.left), ...literals(n.right)]
  : []

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) yield* files(p)
    else if (/\.tsx?$/.test(e.name)) yield p
  }
}

for (const file of files(SRC)) {
  if (SKIP.test(path.relative(SRC, file))) continue
  const src = fs.readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const at = (n) => `${path.relative(ROOT, file)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`
  const bare = (n, text) => {
    const t = text.replace(/\s+/g, ' ').trim()
    if (/\p{L}{2}/u.test(t) && !KEEP.has(t)) problems.push(`${at(n)}: not in tr(): "${t.slice(0, 80)}"`)
  }
  // Texts looked up from a variable are listed in a comment: // i18n: 'Idle', 'Run'
  for (const [, list] of src.matchAll(/\/\/ i18n: (.*)/g)) for (const [, t] of list.matchAll(/'([^']+)'/g)) add(t)
  const effects = /api[\\/]board\.ts$/.test(file)
  ;(function visit(n) {
    if (ts.isCallExpression(n)) {
      const name = n.expression.getText()
      const args = n.arguments
      if (name === 'tr') literals(args[0]).forEach((t) => add(t))
      if (name === 'trn') add(args[2].text, [args[1].text, args[2].text])
      if (name === 'userMessage') literals(args[1]).forEach((t) => add(`Couldn’t ${t}`))
      if (name === 'act') {
        add('Couldn’t complete that action') // useBoardAction's default
        literals(args[2]).forEach((t) => add(`Couldn’t ${t}`))
      }
      if (/^toast\.|Alert\.alert$/.test(name)) args.slice(0, 2).forEach((a) => literals(a).forEach((t) => bare(a, t)))
    }
    // A LED effect's own names for its sliders, translated where they're drawn.
    if (effects && ts.isPropertyAssignment(n) && /^(speed|intensity)$/.test(n.name.getText()) && ts.isStringLiteral(n.initializer)) add(n.initializer.text)
    if (ts.isJsxText(n)) bare(n, n.text)
    if (ts.isJsxAttribute(n) && TEXT_PROPS.test(n.name.getText())) {
      const v = n.initializer
      if (v && ts.isStringLiteral(v)) bare(n, v.text)
      else if (v?.expression) literals(v.expression).forEach((t) => bare(n, t))
    }
    if (!effects && ts.isPropertyAssignment(n) && TEXT_PROPS.test(n.name.getText())) literals(n.initializer).forEach((t) => bare(n, t))
    ts.forEachChild(n, visit)
  })(sf)
}
const { SYMBOLS } = await import(path.join(SRC, 'lib/sandText/symbols.mjs'))
for (const s of Object.values(SYMBOLS)) add(s.label)
for (const [, t] of fs.readFileSync(path.join(SRC, 'lib/wledfx/catalog.ts'), 'utf8').matchAll(/\b(?:speed|intensity): '([^']+)'/g)) add(t)

fs.writeFileSync(path.join(DIR, 'en.json'), JSON.stringify(Object.fromEntries(keys), null, 2) + '\n')

const marks = (s) => [...s.matchAll(/\{\w+\}|HTTP|\d+/g)].map((m) => m[0]).sort().join(' ')
for (const lang of LANGS) {
  const cat = JSON.parse(fs.readFileSync(path.join(DIR, `${lang}.json`), 'utf8'))
  for (const [key, en] of keys) {
    const t = cat[key]
    if (t === undefined) problems.push(`${lang}.json: missing "${key}"`)
    else if (Array.isArray(en) !== Array.isArray(t) || (Array.isArray(t) && t.length !== 2)) problems.push(`${lang}.json: needs ${Array.isArray(en) ? '[one, other]' : 'one text'}: "${key}"`)
    else
      [t].flat().forEach((x, i) => {
        // The "one" form may say it without the number, as in English ("New on the Pattern Hub").
        const want = marks([en].flat()[i])
        const got = marks(x)
        if (!x.trim()) problems.push(`${lang}.json: empty "${key}"`)
        else if (want !== got && !(Array.isArray(t) && i === 0 && got === marks(en[1]))) problems.push(`${lang}.json: "${key}" has [${got}], the English has [${want}]`)
      })
  }
  for (const key of Object.keys(cat)) if (!keys.has(key)) problems.push(`${lang}.json: not in the code any more: "${key}"`)
}

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} to fix (${keys.size} texts).`)
  process.exit(1)
}
console.log(`${keys.size} texts, all translated into ${LANGS.join(' and ')}.`)
