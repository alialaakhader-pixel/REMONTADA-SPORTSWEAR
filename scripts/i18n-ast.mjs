// AST-based i18n codemod for src/App.tsx: wraps Arabic UI strings with t(...).
// Usage: node scripts/i18n-ast.mjs [--apply]
import fs from 'node:fs';
import ts from 'typescript';

const PATH = 'src/App.tsx';
const APPLY = process.argv.includes('--apply');
const src = fs.readFileSync(PATH, 'utf8');
const sf = ts.createSourceFile(PATH, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const AR = /[\u0600-\u06FF]/;

const MANUAL = new Set(['خصم', 'متاح', 'قطعة', 'فقط', 'فقط!']);
const SKIP_KEYS = new Set([
  '،',
  'ملغي', 'تم التسليم', 'جديد', 'قيد التجهيز', 'تم الشحن', 'بانتظار التأكيد', 'تم التأكيد',
  'القاهرة', 'الجيزة', 'الإسكندرية', 'المنوفية', 'الدقهلية', 'الشرقية', 'محافظات الصعيد',
  'ترنجات', 'تيشرتات أندية ومنتخبات', 'تراكات', 'أحذية رياضية', 'أدوات رياضية',
  'كرة القدم', 'الجيم واللياقة', 'الجري', 'كرة السلة', 'ملابس رياضية', 'إكسسوارات',
]);

const edits = [];   // {start, end, text}
const skipped = []; // {line, kind, text}
const newKeys = new Set();

const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;

function isInsideT(node) {
  let p = node.parent;
  while (p) {
    if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === 't') return true;
    if (ts.isFunctionLike(p) || ts.isSourceFile(p)) return false;
    p = p.parent;
  }
  return false;
}

function isModuleLevelData(node) {
  let p = node.parent;
  while (p) {
    if (ts.isVariableDeclaration(p) && p.parent && ts.isVariableDeclarationList(p.parent)
      && p.parent.parent && ts.isVariableStatement(p.parent.parent)
      && p.parent.parent.parent && ts.isSourceFile(p.parent.parent.parent)) return true;
    if (ts.isFunctionLike(p)) return false;
    p = p.parent;
  }
  return false;
}

function isPropertyName(node) {
  const p = node.parent;
  if (!p) return false;
  if (ts.isPropertyAssignment(p) && p.name === node) return true;
  if (ts.isPropertySignature(p) && p.name === node) return true;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
  if (ts.isJsxAttribute(p) && p.name === node) return true;
  return false;
}

const quote = (s) => JSON.stringify(s);

function visit(node) {
  // --- JSX text ---
  if (ts.isJsxText(node)) {
    const raw = node.text;
    if (AR.test(raw) && !isModuleLevelData(node)) {
      const key = raw.trim();
      if (key) {
        const parent = node.parent;
        const mixed = parent && parent.children && parent.children.some((c) => ts.isJsxExpression(c) && c.expression);
        if (SKIP_KEYS.has(key)) {
          skipped.push({ line: lineOf(node.getStart(sf)), kind: 'DATA', text: key });
        } else if (mixed && MANUAL.has(key)) {
          skipped.push({ line: lineOf(node.getStart(sf)), kind: 'MIXED', text: key });
        } else {
          const lead = /^\s/.test(raw) ? ' ' : '';
          const trail = /\s$/.test(raw) ? ' ' : '';
          edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `${lead}{t(${quote(key)})}${trail}` });
          newKeys.add(key);
        }
      }
    }
    return;
  }

  // --- string literals ---
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    const text = node.text;
    if (AR.test(text) && !isInsideT(node) && !isPropertyName(node) && !isModuleLevelData(node)) {
      if (SKIP_KEYS.has(text.trim())) {
        skipped.push({ line: lineOf(node.getStart(sf)), kind: 'DATA', text });
      } else if (node.parent && ts.isJsxAttribute(node.parent) && node.parent.initializer === node) {
        edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `{t(${quote(text.trim())})}` });
        newKeys.add(text.trim());
      } else {
        edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `t(${quote(text)})` });
        newKeys.add(text);
      }
    }
    return;
  }

  // --- template literals with expressions ---
  if (ts.isTemplateExpression(node)) {
    const flat = node.getText(sf);
    if (AR.test(flat)) skipped.push({ line: lineOf(node.getStart(sf)), kind: 'TMPL', text: flat.replace(/\s+/g, ' ') });
    return;
  }

  ts.forEachChild(node, visit);
}

visit(sf);

edits.sort((a, b) => a.start - b.start);
let out = '';
let pos = 0;
for (const e of edits) {
  if (e.start < pos) continue;
  out += src.slice(pos, e.start) + e.text;
  pos = e.end;
}
out += src.slice(pos);

console.log(`edits=${edits.length} skipped=${skipped.length} newKeys=${newKeys.size}`);
const byKind = {};
for (const s of skipped) byKind[s.kind] = (byKind[s.kind] || 0) + 1;
console.log(byKind);
if (process.argv.includes('--report-skipped')) {
  for (const s of skipped) console.log(`  ${s.kind} ${s.line}: ${s.text.slice(0, 120)}`);
}
fs.writeFileSync('/tmp/i18n-newkeys.json', JSON.stringify([...newKeys], null, 1), 'utf8');
if (APPLY) {
  fs.writeFileSync(PATH, out, 'utf8');
  console.log('APPLIED');
}
