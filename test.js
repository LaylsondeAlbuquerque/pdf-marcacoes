const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const core=require('./core');
test('mesmo trecho após zoom usa página e posição, distinguindo ocorrências repetidas',()=>{
  const make=(text,page,offset,w)=>({text,parts:[{page,offset,rects:[{x:.2,y:.3,w,h:.04}]}]});
  const saved=make('Outra palavra',1,12,.4);
  assert.ok(core.sameSelection(saved,make('Outra\npalavra',1,12,.42)));
  assert.ok(!core.sameSelection(saved,make('Outra palavra',1,40,.4)));
  assert.ok(!core.sameSelection(saved,make('Outra palavra',2,12,.4)));
});
const doc={schema:1,id:'abc',pdfPath:'Livros/Teste.pdf',notePath:null,highlights:[{id:'h1',text:'ὁ λόγος\nTexto com [[link]] e *aspas*.',color:'verde',created:'2026-11-09T12:00:00Z',parts:[{page:2,rects:[{x:.1,y:.1,w:.3,h:.03}]}]}]};
test('cinco cores distintas',()=>{assert.equal(new Set(core.COLORS.map(c=>c.hex)).size,5);});
test('rotação preserva posição após volta',()=>{for(const r of [0,90,180,270]){const a={x:.1,y:.2,w:.3,h:.04};const b=core.rotateRect(core.rotateRect(a,r),-r);for(const k of Object.keys(a))assert.ok(Math.abs(a[k]-b[k])<1e-10);}});
test('nota automática não altera comentários nem duplica trechos',()=>{const text=core.newNote(doc)+'\nComentário manual\n';const updated=core.updateNote(text,doc);assert.equal(updated,text);assert.equal(updated.match(/\^pdf-h1/g).length,1);assert.ok(updated.includes('ὁ λόγος'));assert.ok(updated.endsWith('Comentário manual\n'));});
test('bloco editado manualmente falha sem apagar conteúdo',()=>{assert.throws(()=>core.updateNote('Minha nota',doc));assert.throws(()=>core.updateNote(core.newNote(doc).replace(':end',':quebrado'),doc));});
test('nota fica ao lado do livro',()=>assert.equal(core.notePath('Atlas/Livros/Teste.PDF'),'Atlas/Livros/Teste — Marcações.md'));
test('citação em prosa junta linhas do PDF e preserva separações de parágrafo',()=>{
 const text='centre of Jewish\r\n intellectual activity\n\t scientific language.\n \n שָׁלוֹם';
 assert.equal(core.readingText(text),'centre of Jewish intellectual activity scientific language.\n\nשָׁלוֹם');
 assert.equal(core.readingText('well-\n known infor\u00ad\nmation'),'well-known information');
});
test('cria seções antes de marcar, relembra o destino e move citações sem duplicar',async()=>{
 const {p,create,texts}=setup();const path=doc.pdfPath;
 await create(path,'pdf');
 await p.addSection(path,'Introdução');
 const first=p.find(path).activeSectionId;
 const note=p.find(path).notePath;
 assert.ok(texts.get(note).includes('# Introdução\n'));
 texts.set(note,texts.get(note)+'\nComentário pessoal');
 const sel={text:'primeira\n linha',parts:doc.highlights[0].parts};
 await p.record(path,sel,'rosa');const original=p.find(path).highlights[0];
 await p.addSection(path,'Exemplos');
 const second=p.find(path).activeSectionId;
 await p.addSection(path,' exemplos ');
 assert.equal(p.find(path).sections.length,2);
 p.docs.clear();await p.loadRecords();
 await p.record(path,{...sel,text:'outra'},'azul');
 assert.equal(p.find(path).highlights[1].sectionId,second);
 await p.setSection(path,'',original.id);
 assert.ok(texts.get(note).includes('# Sem seção\n'));
 await p.setSection(path,second,original.id);
 await p.setSection(path,first);
 await p.record(path,sel,'verde');
 assert.equal(p.find(path).activeSectionId,first);
 const moved=p.find(path).highlights.find(h=>h.id===original.id);
 assert.equal(moved.sectionId,second);assert.equal(moved.created,original.created);
 const md=texts.get(note);
 assert.ok(!md.includes('# Sem seção'));assert.ok(md.indexOf('# Exemplos')<md.indexOf('> primeira linha'));
 assert.equal(md.split('^pdf-'+original.id).length,2);assert.ok(md.endsWith('Comentário pessoal'));
});
function setup(requestUrl){
 class TFile{constructor(path){this.path=path;this.name=path.split('/').pop();this.extension=path.split('.').pop();}}
 const files=new Map(),texts=new Map();const api={Plugin:class{},Notice:class{},Modal:class{},PluginSettingTab:class{},Setting:class{},TFile,normalizePath:x=>x};
 api.requestUrl=requestUrl;
 const ctx={module:{exports:{}},require:id=>id==='obsidian'?api:core,console,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout,URLSearchParams};
 vm.runInNewContext(fs.readFileSync(__dirname+'/main.js','utf8'),ctx);
 const p=new ctx.module.exports();p.docs=new Map();p.sessions=new Map();p.writing=new Set();p.chain=Promise.resolve();
 const create=async(path,text)=>{if(files.has(path))throw Error('exists');const f=new TFile(path);files.set(path,f);texts.set(path,text);return f;};
 p.app={vault:{getFiles:()=>[...files.values()],getAbstractFileByPath:path=>files.get(path),create,createFolder:async path=>files.set(path,{path}),read:async f=>texts.get(f.path),process:async(f,fn)=>{texts.set(f.path,fn(texts.get(f.path)));}},fileManager:{renameFile:async(f,path)=>{files.delete(f.path);const text=texts.get(f.path);texts.delete(f.path);f.path=path;files.set(path,f);texts.set(path,text);}}};
 p.app.vault.trash=async(f,system)=>{assert.equal(system,false);files.delete(f.path);texts.delete(f.path);};
 p.app.workspace={getLeavesOfType:()=>[]};return {p,files,texts,create};
}
test('tradução envia somente a seleção, reutiliza a consulta e permite repetir após falha',async()=>{
 const calls=[];
 const {p}=setup(async({url})=>{
   calls.push(new URL(url));
   if(calls.length===1)return {status:429,headers:{'Retry-After':'180'}};
   return {status:200,json:[[['livros '],['e línguas']]]};
 });
 p.translations=new Map();
 const source='books & languages';
 const before=Date.now();
 await assert.rejects(p.translate(source),error=>error.retryAt>=before+180000);
 await assert.rejects(p.translate('another word'),error=>error.retryAt===p.googleRetryAt);
 assert.equal(calls.length,1);
 p.googleRetryAt=Date.now()-1;
 const results=await Promise.all([p.translate(source),p.translate(source)]);
 assert.deepEqual(results,['livros e línguas','livros e línguas']);
 assert.equal(calls.length,2);
 assert.deepEqual(Object.fromEntries(calls[1].searchParams),{client:'gtx',sl:'auto',tl:'pt',dt:'t',q:source});
 p.googleRetryAt=Date.now()+60000;
 assert.equal(await p.translate(source),'livros e línguas');
 assert.equal(calls.length,2);
});
test('respeita data de nova tentativa e aumenta pausa quando o servidor omite o prazo',async()=>{
 const date=new Date(Date.now()+360000).toUTCString();
 const {p}=setup(async()=>({status:429,headers:{'retry-after':date}}));p.translations=new Map();
 await assert.rejects(p.translate('one'),error=>error.retryAt===Date.parse(date));
 const {p:limited}=setup(async()=>({status:429}));limited.translations=new Map();
 await assert.rejects(limited.translate('one'));
 assert.equal(limited.googleBackoff,60000);
 limited.googleRetryAt=0;
 await assert.rejects(limited.translate('two'));
 assert.equal(limited.googleBackoff,120000);
});
test('criação, repetição, cinco cores, remoção e reabertura do armazenamento',async()=>{
 const {p,create,files,texts}=setup();await create(doc.pdfPath,'pdf-original');
 const sel={text:doc.highlights[0].text,parts:doc.highlights[0].parts};
 await p.record(doc.pdfPath,sel,'amarelo');await p.record(doc.pdfPath,sel,'rosa');
 assert.equal(p.find(doc.pdfPath).highlights.length,1);assert.equal(p.find(doc.pdfPath).highlights[0].color,'rosa');
 for(const c of core.COLORS)await p.record(doc.pdfPath,{...sel,text:c.id},c.id);
 const record=p.find(doc.pdfPath);assert.equal(record.highlights.length,6);
 const note=record.notePath;texts.set(note,texts.get(note)+'\nMinha observação\n');
 const previous=record.highlights[0];
 await p.recolor(doc.pdfPath,previous.id,'roxo');
 p.docs.clear();await p.loadRecords();
 const edited=p.find(doc.pdfPath).highlights;
 assert.equal(edited.length,6);assert.equal(edited[0].id,previous.id);
 assert.equal(edited[0].text,previous.text);assert.equal(edited[0].color,'roxo');
 assert.ok(texts.get(note).includes('[!pdf-roxo]'));assert.ok(texts.get(note).endsWith('Minha observação\n'));
 await p.remove(doc.pdfPath,record.highlights[0].id);assert.equal(p.find(doc.pdfPath).highlights.length,5);assert.ok(texts.get(note).endsWith('Minha observação\n'));
 p.docs.clear();await p.loadRecords();assert.equal(p.find(doc.pdfPath).highlights.length,5);assert.equal(texts.get(doc.pdfPath),'pdf-original');
});
test('colisão de nome preserva nota existente e reutiliza nota própria',async()=>{
 const {p,create,texts}=setup();await create(doc.pdfPath,'pdf');await create(core.notePath(doc.pdfPath),'nota anterior');
 await p.record(doc.pdfPath,{text:'nova',parts:doc.highlights[0].parts},'azul');const path=p.find(doc.pdfPath).notePath;
 assert.equal(path,'Livros/Teste — Marcações (2).md');assert.equal(texts.get(core.notePath(doc.pdfPath)),'nota anterior');
 await p.record(doc.pdfPath,{text:'segunda',parts:doc.highlights[0].parts},'verde');assert.equal(p.find(doc.pdfPath).notePath,path);
});
test('falha na nota mantém marcação e permite recuperação sem sobrescrever',async()=>{
 const {p,create,texts}=setup();await create(doc.pdfPath,'pdf');await p.record(doc.pdfPath,{text:'um',parts:doc.highlights[0].parts},'azul');
 const path=p.find(doc.pdfPath).notePath;texts.set(path,'anotações sem bloco');
 await assert.rejects(p.record(doc.pdfPath,{text:'dois',parts:doc.highlights[0].parts},'verde'));
 assert.equal(p.find(doc.pdfPath).highlights.length,2);assert.equal(texts.get(path),'anotações sem bloco');
 await p.syncNote(p.find(doc.pdfPath),true);assert.notEqual(p.find(doc.pdfPath).notePath,path);assert.equal(texts.get(path),'anotações sem bloco');
});
test('renomear PDF move a nota e mantém os trechos',async()=>{
 const {p,create}=setup();const file=await create(doc.pdfPath,'pdf');await p.record(doc.pdfPath,{text:'um',parts:doc.highlights[0].parts},'azul');
 await p.app.fileManager.renameFile(file,'Livros/Outro.pdf');await p.renamed(file,doc.pdfPath);
 assert.equal(p.find('Livros/Outro.pdf').notePath,'Livros/Outro — Marcações.md');assert.equal(p.find('Livros/Outro.pdf').highlights.length,1);
});
test('renomear PDF sem fichamento não tenta mover a raiz do cofre',async()=>{
 const {p,create,files}=setup();
 const pdf=await create('Novo.pdf','pdf');
 files.set('',{path:'/'});
 await p.persist({...doc,pdfPath:'Anterior.pdf',highlights:[],notePath:null});
 p.app.fileManager.renameFile=async()=>assert.fail('tentou renomear a raiz');
 await p.renamed(pdf,'Anterior.pdf');
 assert.equal(p.find(pdf.path).notePath,null);
});
test('renomear PDF não arrasta outra nota que ocupou o caminho do fichamento',async()=>{
 const {p,create,texts}=setup();
 const pdf=await create(doc.pdfPath,'pdf');
 await p.record(doc.pdfPath,{text:'citação',parts:doc.highlights[0].parts},'azul');
 const original=p.find(doc.pdfPath).notePath;
 texts.set(original,'Meu texto pessoal');
 await p.app.fileManager.renameFile(pdf,'Outro.pdf');
 await p.renamed(pdf,doc.pdfPath);
 assert.equal(texts.get(original),'Meu texto pessoal');
 assert.match(texts.get(p.find('Outro.pdf').notePath),/citação/);
});
test('exclusão repetida ou de registro ausente não grava arquivos',async()=>{
 const {p,create}=setup();
 await create(doc.pdfPath,'pdf');
 await p.record(doc.pdfPath,{text:'um',parts:doc.highlights[0].parts},'verde');
 await p.remove(doc.pdfPath,p.find(doc.pdfPath).highlights[0].id);
 p.persist=async()=>assert.fail('gravou sem ter marcação para remover');
 await p.remove(doc.pdfPath,'ausente');
 await p.remove('Sem registro.pdf','ausente');
});
test('ordena pelo texto do PDF mesmo com retângulos de PDF rotacionado',()=>{
 const a=structuredClone(doc.highlights[0]),b=structuredClone(a);
 a.parts[0].offset=100;b.parts[0].offset=10;a.parts[0].rects[0].y=.1;b.parts[0].rects[0].y=.9;
 assert.ok(core.compareHighlights(a,b)>0);
});
test('trechos da mesma linha seguem da esquerda para a direita',()=>{
 const a=structuredClone(doc.highlights[0]),b=structuredClone(a);
 a.parts[0].rects=[{x:.7,y:.10001,w:.1,h:.02}];b.parts[0].rects=[{x:.1,y:.101,w:.1,h:.02}];
 assert.ok(core.compareHighlights(a,b)>0);
});
test('inicialização aguarda a lista de arquivos do cofre ficar pronta',async()=>{
 const {p,create}=setup();const stored=await create('Sistema/Marcações de PDF/Dados/abc.json',JSON.stringify(doc));
 const getFiles=p.app.vault.getFiles;p.app.vault.getFiles=()=>[];
 let ready;global.window={setInterval:()=>0};
 p.loadData=async()=>({});p.addSettingTab=()=>{};p.addCommand=()=>{};p.registerEvent=()=>{};p.registerInterval=()=>{};
 p.app.workspace.on=()=>({});p.app.workspace.onLayoutReady=cb=>ready=cb;p.app.vault.on=()=>({});
 // The VM uses its own globals; supply the same timer interface there.
 const source=fs.readFileSync(__dirname+'/main.js','utf8');
 const api={Plugin:class{},Notice:class{},Modal:class{},PluginSettingTab:class{},Setting:class{},TFile:stored.constructor,normalizePath:x=>x};
 const ctx={module:{exports:{}},require:id=>id==='obsidian'?api:core,window:{setInterval:()=>0},console};vm.runInNewContext(source,ctx);
 const cold=new ctx.module.exports();Object.assign(cold,{app:p.app,loadData:p.loadData,addSettingTab:p.addSettingTab,addCommand:p.addCommand,registerEvent:p.registerEvent,registerInterval:p.registerInterval});
 await cold.onload();assert.equal(cold.docs.size,0);assert.equal(cold.recordsReady,false);
 p.app.vault.getFiles=getFiles;ready();await cold.chain;
 assert.equal(cold.docs.size,1);assert.equal(cold.recordsReady,true);
});
test('seções antigas, subseções, ordem e tags sobrevivem à reabertura', async()=>{
 const {p,create,texts}=setup(),path=doc.pdfPath;
 await create(path,'pdf');
 await p.addSection(path,'Primeira');
 const root=p.find(path).activeSectionId;
 const legacy=p.documentForPdf(path);delete legacy.sections[0].parentId;
 await p.persist(legacy);
 await p.addSection(path,'Segunda');const other=p.find(path).activeSectionId;
 await p.addSection(path,'Parte',root);const child=p.find(path).activeSectionId;
 await p.addSection(path,'Outra parte',root);const sibling=p.find(path).activeSectionId;
 await p.record(path,{text:'Citação',parts:doc.highlights[0].parts},'verde');
 const id=p.find(path).highlights[0].id;
 await p.setSection(path,child,id);
 await p.setTags(path,id,'#arte, Fé arte teologia/ética');
 await assert.rejects(p.setTags(path,id,'inválida?'));
 await p.moveSection(path,other,-1);
 await p.moveSection(path,sibling,-1);
 await p.renameSection(path,root,'Fundamentos');
 await assert.rejects(p.renameSection(path,sibling,'Parte'));
 await p.addSection(path,'Parte',other);
 await assert.rejects(p.addSection(path,'Outro nível',child));
 p.docs.clear();await p.loadRecords();
 const saved=p.find(path),mark=saved.highlights[0];
 const md=texts.get(saved.notePath);
 assert.deepEqual([...mark.tags],['arte','Fé','teologia/ética']);
 assert.equal(mark.id,id);assert.equal(mark.sectionId,child);
 assert.match(md,/# Segunda\n[\s\S]*## Parte\n[\s\S]*# Fundamentos\n[\s\S]*## Outra parte\n[\s\S]*## Parte\n[\s\S]*> Citação/);
 assert.match(md,/> #arte #Fé #teologia\/ética/);
 await p.setTags(path,id,'');
 assert.ok(!texts.get(saved.notePath).includes('#arte'));
});

test('excluir seção com subseções realoca, solta no início ou exclui somente suas citações',async()=>{
 for(const mode of ['loose','move','new','delete']){
  const {p,create,texts}=setup(),path=doc.pdfPath;
  await create(path,'pdf');
  await p.addSection(path,'Raiz');const root=p.find(path).activeSectionId;
  await p.addSection(path,'Filha',root);const child=p.find(path).activeSectionId;
  await p.record(path,{text:'Citação da filha',parts:doc.highlights[0].parts},'rosa');
  const mark=p.find(path).highlights[0];await p.setTags(path,mark.id,'ética');
  await p.addSection(path,'Outra');const target=p.find(path).activeSectionId;
  await p.record(path,{text:'Citação externa',parts:doc.highlights[0].parts},'azul');
  const sig=JSON.stringify([[root,child].sort(),[mark.id]]);
  await assert.rejects(p.deleteSection(path,root,sig,'move',child));
  await assert.rejects(p.deleteSection(path,root,'desatualizado','delete'));
  await p.deleteSection(path,root,sig,mode==='new'?'move':mode,target,mode==='new'?'Nova':null);
  const d=p.find(path),kept=d.highlights.find(h=>h.id===mark.id),md=texts.get(d.notePath);
  assert.ok(!md.includes('# Raiz')&&!md.includes('## Filha'));
  assert.ok(md.includes('Citação externa'));
  if(mode==='loose')assert.ok(md.indexOf('# Sem seção')<md.indexOf('# Outra')&&kept.sectionId===null);
  if(mode==='move')assert.equal(kept.sectionId,target);
  if(mode==='new')assert.equal(d.sections.find(s=>s.id===kept.sectionId).name,'Nova');
  if(mode==='delete')assert.equal(kept,undefined);
  else assert.equal(kept.tags[0],'ética');
 }
});
test('última seção ou marcação envia apenas o fichamento automático à lixeira e permite recomeçar',async()=>{
 const {p,create,files,texts}=setup(),path=doc.pdfPath;
 await create(path,'pdf');await p.addSection(path,'Texto');
 let d=p.find(path);const note=d.notePath,section=d.activeSectionId;
 await p.record(path,{text:'Seleção',parts:doc.highlights[0].parts},'rosa');
 await p.remove(path,p.find(path).highlights[0].id);assert.ok(files.has(note));
 await p.deleteSection(path,section,JSON.stringify([[section],[]]),'delete');
 assert.ok(!files.has(note)&&files.has(path));assert.equal(p.find(path).notePath,null);
 await p.syncNote(p.find(path),true);assert.ok(!files.has(note));
 await p.record(path,{text:'Outra',parts:doc.highlights[0].parts},'azul');
 assert.equal(p.find(path).notePath,note);
 const mark=p.find(path).highlights[0];texts.set(note,texts.get(note)+'\nMinha reflexão');
 await p.remove(path,mark.id);assert.ok(texts.get(note).endsWith('Minha reflexão'));
 assert.ok(!texts.get(note).includes('> Outra'));
});
test('limpeza pode ser repetida quando a lixeira falha',async()=>{
 const {p,create,files}=setup(),path=doc.pdfPath;
 await create(path,'pdf');await p.record(path,{text:'Uma',parts:doc.highlights[0].parts},'verde');
 const d=p.find(path),trash=p.app.vault.trash;
 p.app.vault.trash=async()=>{throw Error('indisponível')};
 await assert.rejects(p.remove(path,d.highlights[0].id));
 assert.ok(files.has(d.notePath));p.app.vault.trash=trash;
 await p.syncNote(p.find(path));assert.ok(!files.has(d.notePath));
});
