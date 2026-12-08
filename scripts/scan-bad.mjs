import fs from 'node:fs';
import ts from 'typescript';
const PATH='src/App.tsx';
const src=fs.readFileSync(PATH,'utf8');
const sf=ts.createSourceFile(PATH,src,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const lineOf=(p)=>sf.getLineAndCharacterOfPosition(p).line+1;
function visit(n){
  if((ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n)) && /\bt\(["']/.test(n.text))
    console.log('STR-BAD',lineOf(n.getStart(sf)),JSON.stringify(n.text).slice(0,200));
  if(ts.isJsxText(n) && /\bt\(["']/.test(n.text)) console.log('JSX-BAD',lineOf(n.getStart(sf)),JSON.stringify(n.text.trim()).slice(0,200));
  ts.forEachChild(n,visit);
}
visit(sf);
