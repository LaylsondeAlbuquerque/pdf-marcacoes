"use strict";
// Snapshot only our data directory before asynchronous reads or Sync updates.
function jsonFilesIn(vault,path){
  const files=[];
  const visit=folder=>{
    for(const child of folder?.children||[]){
      if(child.children)visit(child);
      else if(child.extension==='json')files.push(child);
    }
  };
  visit(vault.getAbstractFileByPath(path));
  return files;
}
const COLORS = [
  {id:'amarelo', label:'Amarelo', hex:'#f5ce47'},
  {id:'verde', label:'Verde', hex:'#60cd91'},
  {id:'azul', label:'Azul', hex:'#6cb9f4'},
  {id:'rosa', label:'Rosa', hex:'#f18bb4'},
  {id:'roxo', label:'Roxo', hex:'#b69aee'}
];
const colorFor = id => COLORS.find(color=>color.id===id)||COLORS[0];
const escapeMD = text => String(text).replace(/([\\`*_{}\[\]<>])/g,'\\$1');
const pdfLink = (path,page,label) => `[${escapeMD(label)}](<${encodeURI(path).replace(/#/g,'%23').replace(/\?/g,'%3F')}${page ? '#page='+page : ''}>)`;
function notePath(pdfPath) { return pdfPath.replace(/\.pdf$/i, '')+' — Marcações.md'; }
function rotatePoint(x,y,rotation) {
  switch(((rotation%360)+360)%360) { case 90:return [1-y,x]; case 180:return [1-x,1-y];case 270:return [y,1-x]; default:return [x,y]; }
}
function rotateRect(rect,rotation) {
  const points=[[rect.x,rect.y],[rect.x+rect.w,rect.y],[rect.x,rect.y+rect.h],[rect.x+rect.w,rect.y+rect.h]].map(p=>rotatePoint(...p,rotation));
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return {x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
}
function sameSelection(a,b) {
  return a.text.replace(/\s/g,'')===b.text.replace(/\s/g,'') && a.parts.length===b.parts.length && a.parts.every((part,i)=>{
    const other=b.parts[i];
    if(part.page!==other.page)return false;
    if(Number.isInteger(part.offset)&&Number.isInteger(other.offset))return part.offset===other.offset;
    return JSON.stringify(part.rects)===JSON.stringify(other.rects);
  });
}
// Keep the captured text and page anchors intact; reflow only the reading copy.
function readingText(text) {
  return text.replace(/\r\n?/g,'\n').trim().split(/\n(?:[^\S\n]*\n)+/u)
    .map(paragraph=>paragraph.trim()
      .replace(/\u00ad[^\S\n]*\n[^\S\n]*/gu,'')
      .replace(/(\p{L}[-\u2010])[^\S\n]*\n[^\S\n]*(?=\p{Ll})/gu,'$1')
      .replace(/[^\S\n]*\n[^\S\n]*/gu,' '))
    .join('\n\n');
}
// Existing section records have no parentId and are top-level sections.
function sectionOutline(sections=[]) {
  const outline=[];
  for(const root of sections.filter(s=>!s.parentId)){
    outline.push({section:root,depth:1,label:root.name});
    for(const child of sections.filter(s=>s.parentId===root.id)){
      outline.push({section:child,depth:2,label:root.name+' › '+child.name});
    }
  }
  return outline;
}
function parseTags(input) {
  const tags=new Map();
  for(const token of input.normalize('NFC').split(/[\s,;]+/u).filter(Boolean)){
    const tag=token.replace(/^#/,'');
    if(!/^[\p{L}\p{M}\p{N}_-]+(?:\/[\p{L}\p{M}\p{N}_-]+)*$/u.test(tag)||/^\p{N}+$/u.test(tag))
      throw Error('Tag inválida: '+token+'. Use letras, números, hífen, sublinhado ou barra.');
    const key=tag.toLocaleLowerCase('pt-BR');
    if(!tags.has(key))tags.set(key,tag);
  }
  return [...tags.values()];
}
function groupHighlights(doc){
  const loose={label:'Sem seção',marks:[]};
  const groups=new Map(sectionOutline(doc?.sections).map(entry=>[entry.section.id,{...entry,marks:[]}]));
  for(const mark of doc?.highlights||[]){
    (groups.get(mark.sectionId)||loose).marks.push(mark);
  }
  const result=[loose,...groups.values()];
  for(const group of result){
    group.marks.sort((a,b)=>rank(a)-rank(b)||compareHighlights(a,b));
  }
  return result;
}
// Order is local to the destination. Never change physical coordinates or the
// array used to paint highlights and resolve clicks on overlapping passages.
const rank=h=>Number.isSafeInteger(h.manualOrder)?h.manualOrder:Number.MAX_SAFE_INTEGER;
function assignSection(doc,marks,sectionId){
  let last=-1;
  for(const other of doc.highlights){
    if((other.sectionId||null)===sectionId && Number.isSafeInteger(other.manualOrder))
      last=Math.max(last,other.manualOrder);
  }
  for(const mark of marks){
    mark.sectionId=sectionId;
    if(last>=0)mark.manualOrder=++last;
    else delete mark.manualOrder;
  }
}
function placeHighlight(doc,id,sectionId,anchorId=null,after=false){
  const mark=doc.highlights.find(h=>h.id===id);
  const target=groupHighlights(doc).find(g=>(g.section?.id||null)===sectionId);
  if(!mark||!target)throw Error('A marcação ou o destino mudou. Confira a lista atualizada.');
  if(id===anchorId)return false;
  const next=target.marks.filter(h=>h!==mark);
  const anchor=anchorId===null?0:next.findIndex(h=>h.id===anchorId);
  if(anchor<0)throw Error('A posição de destino mudou. Confira a lista atualizada.');
  next.splice(anchor+(anchorId!==null&&after?1:0),0,mark);
  if(next.length===target.marks.length && next.every((h,i)=>h===target.marks[i]))return false;
  mark.sectionId=sectionId;
  next.forEach((h,i)=>{h.manualOrder=i;});
  return true;
}
function renderBlock(doc) {
  const rows=[`<!-- pdf-marcacoes:${doc.id}:start -->`, '## Trechos marcados', '', 'PDF: '+pdfLink(doc.pdfPath,null,doc.pdfPath.split('/').pop()),''];
  function appendHighlight(h){
    const color=colorFor(h.color);
    const pages=[...new Set(h.parts.map(p=>p.page))];
    rows.push(`> [!pdf-${color.id}] ${color.label} · ${pages.map(p=>pdfLink(doc.pdfPath,p,'p. '+p)).join(' · ')}`,
      ...escapeMD(readingText(h.text)).split('\n').map(line=>line?'> '+line:'>'),`>`, `> Marcado em ${new Date(h.created).toLocaleString('pt-BR')}`);
    if(h.tags?.length)rows.push('> '+h.tags.map(tag=>'#'+tag).join(' '));
    rows.push('', '^pdf-'+h.id, '');
  }
  const groups=groupHighlights(doc);
  for(const {section,depth,marks} of groups){
    if(section)rows.push('#'.repeat(depth)+' '+escapeMD(section.name).replace(/#/g,'\\#'),'');
    else if(marks.length&&groups.length>1)rows.push('# Sem seção','');
    marks.forEach(appendHighlight);
  }
  if(!doc.highlights.length&&groups.length===1)rows.push('Nenhuma marcação ativa.','');
  rows.push(`<!-- pdf-marcacoes:${doc.id}:end -->`);
  return rows.join('\n');
}
function compareHighlights(a,b){
  const aa=a.parts[0],bb=b.parts[0];if(aa.page!==bb.page)return aa.page-bb.page;
  if(Number.isFinite(aa.offset)&&Number.isFinite(bb.offset)&&aa.offset!==bb.offset)return aa.offset-bb.offset;
  const ar=aa.rects.map(r=>rotateRect(r,aa.readingRotation||0)),br=bb.rects.map(r=>rotateRect(r,bb.readingRotation||0));
  const ay=Math.min(...ar.map(r=>r.y)),by=Math.min(...br.map(r=>r.y));
  // Tiny vertical differences within a text line must not reverse left-to-right order.
  const line=Math.min(...ar.map(r=>r.h),...br.map(r=>r.h))*.5;
  if(Math.abs(ay-by)>Math.max(line,.002))return ay-by;
  return Math.min(...ar.map(r=>r.x))-Math.min(...br.map(r=>r.x))||a.created.localeCompare(b.created);
}
function updateNote(text,doc) {
  const start=`<!-- pdf-marcacoes:${doc.id}:start -->`,end=`<!-- pdf-marcacoes:${doc.id}:end -->`;
  const a=text.indexOf(start),b=text.indexOf(end);
  if(a===-1&&b===-1)throw Error('Bloco automático ausente. A nota foi preservada; use Recuperar nota.');
  if(a<0||b<a||text.indexOf(start,a+start.length)>=0||text.indexOf(end,b+end.length)>=0)throw Error('Bloco automático alterado. A nota foi preservada; use Recuperar nota.');
  return text.slice(0,a)+renderBlock(doc)+text.slice(b+end.length);
}
function newNote(doc) {
  const title=doc.pdfPath.split('/').pop().replace(/\.pdf$/i,'');
  return `---\ntags:\n  - tipo/marcacoes-pdf\npdf_marcacoes_id: ${doc.id}\n---\n\n# ${escapeMD(title)} — Marcações\n\n## Minhas anotações\n\nEscreva seus comentários aqui. Os trechos abaixo são atualizados pelo leitor.\n\n${renderBlock(doc)}\n`;
}
module.exports={jsonFilesIn,COLORS,colorFor,escapeMD,pdfLink,notePath,rotatePoint,rotateRect,sameSelection,compareHighlights,readingText,sectionOutline,parseTags,groupHighlights,assignSection,placeHighlight,renderBlock,updateNote,newNote};
