"use strict";
const {Plugin, Notice, Modal, setIcon, setTooltip, Platform, PluginSettingTab, Setting, TFile, getAllTags, requestUrl}=require('obsidian');
const core=require('./core');
const {COLORS,colorFor,notePath,rotateRect,sameSelection,groupHighlights,readingText,sectionOutline,parseTags,newNote,updateNote}=core;
const {PdfTagCatalog,documentTags}=require('./pdf-tags');
const {InkStore,InkController}=require('./ink');
const DATA='Sistema/Marcações de PDF/Dados';
const uuid=()=>crypto.randomUUID().replace(/-/g,'');
const clone=x=>JSON.parse(JSON.stringify(x));
const isPdf=file=>file?.extension?.toLowerCase()==='pdf';
const round=n=>Math.round(n*100000)/100000;
function element(parent,tag,cls,text) {
  const el=parent.ownerDocument.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;parent.appendChild(el);return el;
}
function labelControl(control,label){
  control.setAttribute('aria-label',label);
  if(typeof setTooltip==='function')setTooltip(control,label,{placement:'top'});
  else control.title=label;
}
function iconButton(parent,icon,label,cls=''){
  const button=element(parent,'button','pdfm-icon '+cls);
  button.type='button';
  setIcon(button,icon);
  labelControl(button,label);
  return button;
}
function swatch(parent,color,label){
  const button=element(parent,'button','pdfm-swatch');
  button.type='button';
  button.style.setProperty('--pdfm-color',color.hex);
  labelControl(button,label+' '+color.label);
  return button;
}
const tagKey=tag=>tag.normalize('NFC').replace(/^#/,'').toLocaleLowerCase('pt-BR');
const tagSearch=tag=>tagKey(tag).normalize('NFD').replace(/\p{M}/gu,'');
function fileTagEdits(original,input){
  // Envie só a diferença para que uma tag de citação não vire uma tag permanente do arquivo.
  const next=parseTags(input),before=new Set(original.map(tagKey)),after=new Set(next.map(tagKey));
  return [
    ...original.filter(tag=>!after.has(tagKey(tag))).map(from=>({from,to:null})),
    ...next.filter(tag=>!before.has(tagKey(tag))).map(to=>({from:null,to}))
  ];
}
function tagEditor(form,existing,known,caption='Tags da citação'){
  const selected=new Map(existing.map(tag=>[tagKey(tag),tag]));
  const label=element(form,'label','',caption);
  const chips=element(form,'div','pdfm-tag-chips');
  const controls=element(form,'div','pdfm-tag-entry');
  const input=element(controls,'input');
  input.id=form.id+'-tag';
  label.htmlFor=input.id;
  input.placeholder='Buscar ou criar uma tag';
  input.autocomplete='off';
  input.spellcheck=false;
  input.setAttribute('autocapitalize','off');
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  const add=iconButton(controls,'plus','Adicionar tags');
  const list=element(form,'div','pdfm-tag-suggestions');
  list.id=form.id+'-tags';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label','Tags existentes');
  input.setAttribute('aria-controls',list.id);
  const error=element(form,'div','pdfm-tag-error');
  error.setAttribute('role','status');
  let matches=[],active=-1;
  const closeList=()=>{
    list.hidden=true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  };
  const drawChips=()=>{
    chips.replaceChildren();
    for(const [key,tag] of selected){
      const chip=element(chips,'div','pdfm-tag-chip');
      element(chip,'span','','#'+tag);
      iconButton(chip,'x','Remover #'+tag).onclick=()=>{
        selected.delete(key);
        drawChips();
        input.focus();
      };
    }
    chips.hidden=!selected.size;
  };
  const showError=message=>{
    error.textContent=message;
    error.hidden=!message;
    input.setAttribute('aria-invalid',String(!!message));
  };
  const addTags=text=>{
    try{
      for(const tag of parseTags(text)){
        const key=tagKey(tag);
        if(!selected.has(key))selected.set(key,known.get(key)||tag);
      }
    }catch(e){
      showError(e.message);
      input.focus();
      return false;
    }
    input.value='';
    showError('');
    drawChips();
    closeList();
    return true;
  };
  const choose=tag=>{addTags(tag);input.focus();};
  const suggest=()=>{
    list.replaceChildren();
    active=-1;
    const query=tagSearch(input.value.trim());
    const available=[...known].filter(([key])=>!selected.has(key));
    const starts=[],contains=[];
    if(query&&!/[\s,;]/u.test(query)){
      for(const [,tag] of available){
        const name=tagSearch(tag);
        if(name.startsWith(query))starts.push(tag);
        else if(name.includes(query))contains.push(tag);
      }
    }
    matches=starts.concat(contains).slice(0,8);
    matches.forEach((tag,i)=>{
      const option=element(list,'div','pdfm-tag-option','#'+tag);
      option.id=list.id+'-'+i;
      option.setAttribute('role','option');
      option.setAttribute('aria-selected','false');
      option.onmousedown=e=>e.preventDefault();
      option.onclick=()=>choose(tag);
    });
    closeList();
    if(matches.length){
      list.hidden=false;
      input.setAttribute('aria-expanded','true');
    }
  };
  input.oninput=()=>{showError('');suggest();};
  input.onfocus=suggest;
  input.onblur=e=>{if(e.relatedTarget&&!list.contains(e.relatedTarget))closeList();};
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'&&!list.hidden){
      e.stopPropagation();
      e.preventDefault();
      closeList();
    }else if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!list.hidden){
      e.preventDefault();
      const step=e.key==='ArrowDown'?1:-1;
      const next=active<0&&step<0?matches.length-1:(active+step+matches.length)%matches.length;
      list.children[active]?.setAttribute('aria-selected','false');
      active=next;
      const option=list.children[active];
      option.setAttribute('aria-selected','true');
      input.setAttribute('aria-activedescendant',option.id);
      option.scrollIntoView({block:'nearest'});
    }else if(e.key==='Enter'&&input.value.trim()){
      e.preventDefault();
      if(!list.hidden&&active>=0)choose(matches[active]);
      else choose(input.value);
    }
  };
  add.onclick=()=>choose(input.value);
  drawChips();
  showError('');
  closeList();
  return ()=>{
    if(input.value.trim()&&!addTags(input.value))return null;
    return [...selected.values()].join(' ');
  };
}
function placePalette(box,x,y){
  const win=box.ownerDocument.defaultView;
  box.style.left=Math.max(6,Math.min(x,win.innerWidth-box.offsetWidth-6))+'px';
  box.style.top=Math.max(6,y+10+box.offsetHeight>win.innerHeight?y-box.offsetHeight-10:y+10)+'px';
}
function fitPalette(box){
  if(!box||box.parentElement!==box.ownerDocument.body)return;
  const rect=box.getBoundingClientRect(),win=box.ownerDocument.defaultView;
  if(rect.right>win.innerWidth-4)box.style.left=Math.max(4,win.innerWidth-rect.width-4)+'px';
  if(rect.bottom>win.innerHeight-4)box.style.top=Math.max(4,win.innerHeight-rect.height-4)+'px';
}
function sectionOptions(parent,doc,value,label){
  const select=element(parent,'select','pdfm-section-select');
  select.setAttribute('aria-label',label);
  element(select,'option','','Sem seção').value='';
  for(const {section,label} of sectionOutline(doc?.sections))element(select,'option','',label).value=section.id;
  select.value=value||'';
  return select;
}
function sectionControls(panel,doc,active,actions){
  const controls=element(panel,'div','pdfm-section-actions');
  const edit=(kind)=>{
    panel.querySelector('.pdfm-section-form')?.remove();
    const form=element(panel,'form','pdfm-section-form');
    const input=element(form,'input');
    input.placeholder=kind==='rename'?'Título da seção':kind==='child'?'Nome da subseção':'Nome da seção';
    input.setAttribute('aria-label',input.placeholder);
    input.required=true;
    if(kind==='rename')input.value=active.name;
    iconButton(form,'check','Salvar título').type='submit';
    form.onsubmit=e=>{
      e.preventDefault();const title=input.value;
      if(kind==='rename')actions.rename(active.id,title);
      else actions.create(title,kind==='child'?active.id:null);
    };
    actions.fit?.();
    input.focus();input.select();
  };
  iconButton(controls,'folder-plus','Nova seção').onclick=()=>edit('root');
  if(!active){actions.fit?.();return;}
  if(!active.parentId)iconButton(controls,'list-tree','Nova subseção').onclick=()=>edit('child');
  iconButton(controls,'pencil','Renomear').onclick=()=>edit('rename');
  const siblings=doc.sections.filter(s=>(s.parentId||null)===(active.parentId||null));
  for(const [step,label] of [[-1,'Subir'],[1,'Descer']]){
    const button=iconButton(controls,step<0?'arrow-up':'arrow-down',label);
    button.disabled=!siblings[siblings.indexOf(active)+step];
    button.onclick=()=>actions.move(active.id,step);
  }
  iconButton(controls,'trash-2','Excluir seção','pdfm-danger').onclick=()=>actions.remove(active.id);
  actions.fit?.();
}
function sectionTitle(title){
  const name=title.replace(/\s+/g,' ').trim();
  if(!name||name.toLocaleLowerCase('pt-BR')==='sem seção')throw Error('Escolha um nome para a seção diferente de “Sem seção”.');
  return name;
}
function siblingWithName(sections,name,parentId){
  return sections.find(s=>(s.parentId||null)===parentId&&s.name.localeCompare(name,'pt-BR',{sensitivity:'accent'})===0);
}
function emptyRecord(doc){return !doc.highlights.length&&!doc.sections?.length;}
function deletionScope(doc,id){
  const section=doc?.sections?.find(s=>s.id===id);
  if(!section)throw Error('A seção já não está disponível.');
  const ids=new Set([id,...doc.sections.filter(s=>s.parentId===id).map(s=>s.id)]);
  const marks=doc.highlights.filter(h=>ids.has(h.sectionId));
  const signature=JSON.stringify([[...ids].sort(),marks.map(h=>h.id).sort()]);
  return {section,ids,count:marks.length,signature};
}
class GoogleRateLimit extends Error {
  constructor(until){super('Consultas ao Google temporariamente limitadas.');this.retryAt=until;}
}
class PDFMarcacoes extends Plugin {
  async onload() {
    this.settings=Object.assign({color:'amarelo',automatic:false,translateWords:true},await this.loadData());
    this.translations=new Map();
    this.docs=new Map(); this.sessions=new Map();this.chain=Promise.resolve();this.stopped=false;
    this.writing=new Set();this.recordsReady=false;
    this.pdfTags=new PdfTagCatalog(this.app.vault);
    this.inkStore=new InkStore(this);
    this.addSettingTab(new Options(this.app,this));
    this.addCommand({id:'open-note',name:'Abrir nota do PDF atual',callback:()=>this.active(s=>this.openNote(s.path))});
    this.addCommand({id:'edit-file-tags',name:'Editar tags do PDF atual',callback:()=>this.active(s=>s.openFileTags())});
    this.addCommand({id:'mark-selection',name:'Marcar seleção com a cor atual',callback:()=>this.active(s=>s.commit(this.settings.color))});
    this.addCommand({id:'manage',name:'Ver e remover marcações do PDF atual',callback:()=>this.active(s=>new Highlights(this.app,this,s.path).open())});
    this.addCommand({id:'handwriting',name:'Alternar escrita à mão',callback:()=>this.active(s=>s.ink.toggle(!s.ink.enabled))});
    this.addCommand({id:'retry-notes',name:'Atualizar notas pendentes',callback:()=>this.run(async()=>{for(const doc of this.docs.values())await this.syncNote(doc);new Notice('Notas de marcações atualizadas.');})});
    this.addCommand({id:'sync-pdf-tags',name:'Atualizar tags do PDF atual',callback:()=>this.active(s=>this.fire(async()=>{
      const doc=this.find(s.path);
      if(doc)await this.syncPdfTags(doc);
      else await this.pdfTags.read(this.app.vault.getAbstractFileByPath(s.path),true);
    }))});
    this.registerEvent(this.app.workspace.on('layout-change',()=>this.refresh()));
    this.registerEvent(this.app.workspace.on('file-open',file=>{this.refresh();this.indexPdfTags(file);}));
    this.registerEvent(this.app.vault.on('rename',(file,old)=>this.fire(()=>this.renamed(file,old))));
    this.registerEvent(this.app.vault.on('delete',file=>{
      if(this.inkStore.isPage(file))this.fire(()=>{this.inkStore.pages.delete(file.path);this.paint();});
      if(isPdf(file)||file.children)this.fire(()=>this.pdfTags.move(file.path,null));
    }));
    const refreshRecord=file=>{
      if(this.inkStore.isPage(file)&&!this.writing.has(file.path))
        this.fire(async()=>{await this.inkStore.read(file);this.paint();});
      if(file.path.startsWith(DATA+'/')&&file.extension==='json'&&!this.writing.has(file.path))
        this.fire(async()=>{await this.readRecord(file);this.paint();});
    };
    for(const event of ['create','modify'])this.registerEvent(this.app.vault.on(event,refreshRecord));
    // Wait for the vault to populate the data folders on cold startup.
    this.app.workspace.onLayoutReady(()=>this.fire(async()=>{
      await this.loadRecords();await this.inkStore.load();this.recordsReady=true;this.paint();this.refresh();
      for(const leaf of this.sessions.keys())this.indexPdfTags(leaf.view.file);
      for(const doc of this.docs.values())if(emptyRecord(doc)&&doc.notePath)await this.syncNote(doc);
    }));
    this.registerInterval(window.setInterval(()=>this.refresh(),1500));
  }
  onunload(){this.stopped=true;for(const s of this.sessions.values())s.destroy();this.sessions.clear();}
  run(fn){const job=this.chain.then(fn);this.chain=job.catch(e=>{console.error('PDF Marcações',e);new Notice('PDF Marcações: '+e.message,9000);});return job;}
  fire(fn){void this.run(fn).catch(()=>{});}
  async translate(text){
    if(this.translations.has(text))return this.translations.get(text);
    if(Date.now()<this.googleRetryAt)throw new GoogleRateLimit(this.googleRetryAt);
    const params=new URLSearchParams({client:'gtx',sl:'auto',tl:'pt',dt:'t',q:text});
    const result=requestUrl({url:'https://translate.googleapis.com/translate_a/single?'+params,throw:false}).then(response=>{
      if(response.status===429){
        const header=Object.entries(response.headers||{}).find(([name])=>name.toLowerCase()==='retry-after')?.[1]?.trim();
        const now=Date.now();
        const delay=/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-now;
        const wait=Number.isFinite(delay)&&delay>0?delay:Math.min((this.googleBackoff||30000)*2,900000);
        this.googleBackoff=wait;
        this.googleRetryAt=Math.max(this.googleRetryAt||0,now+wait);
        throw new GoogleRateLimit(this.googleRetryAt);
      }
      if(response.status!==200)throw Error('Falha na consulta.');
      const segments=response.json?.[0];
      const translation=Array.isArray(segments)&&segments.map(segment=>typeof segment?.[0]==='string'?segment[0]:'').join('').trim();
      if(!translation)throw Error('Resposta vazia.');
      if(!(Date.now()<this.googleRetryAt))this.googleBackoff=0;
      return translation;
    });
    if(this.translations.size>=100)this.translations.delete(this.translations.keys().next().value);
    this.translations.set(text,result);
    try{return await result;}catch(error){
      if(this.translations.get(text)===result)this.translations.delete(text);
      throw error;
    }
  }
  async loadRecords(){
    for(const file of core.jsonFilesIn(this.app.vault,DATA))await this.readRecord(file);
  }
  async readRecord(f){
    try {const d=JSON.parse(await this.app.vault.read(f));if(d.schema===1&&typeof d.id==='string'&&typeof d.pdfPath==='string'&&Array.isArray(d.highlights))this.docs.set(d.id,d);}
    catch(e){console.error('PDF Marcações: não foi possível ler '+f.path,e);new Notice('Não foi possível ler marcações: '+f.name);}
  }
  find(path){return [...this.docs.values()].find(d=>d.pdfPath===path);}
  async folders(path){let prefix='';for(const part of path.split('/')){prefix=prefix?prefix+'/'+part:part;if(!this.app.vault.getAbstractFileByPath(prefix))await this.app.vault.createFolder(prefix);}}
  async persist(doc){
    await this.folders(DATA);
    const path=DATA+'/'+doc.id+'.json';
    this.writing.add(path);
    try{
      const file=this.app.vault.getAbstractFileByPath(path);
      const text=JSON.stringify(doc,null,2);
      if(file)await this.app.vault.process(file,()=>text);
      else await this.app.vault.create(path,text);
      this.docs.set(doc.id,doc);
    }finally{
      this.writing.delete(path);
    }
  }
  async syncNote(doc,recover=false){
    const f=doc.notePath&&this.app.vault.getAbstractFileByPath(doc.notePath);
    if(f&&(!recover||emptyRecord(doc))&&(!(f instanceof TFile)||f.extension.toLowerCase()!=='md')){
      throw Error('O caminho do fichamento não aponta para uma nota Markdown.');
    }
    if(emptyRecord(doc)){
      if(!f){
        if(doc.notePath)await this.persist({...doc,notePath:null});
        return null;
      }
      const original=await this.app.vault.read(f);
      const cleaned=updateNote(original,doc);
      const normalized=s=>s.replace(/\r\n/g,'\n').trimEnd();
      if(normalized(cleaned)===normalized(newNote(doc))){
        // Never trash a file with unsaved editor changes or a newer disk revision.
        for(const leaf of this.app.workspace.getLeavesOfType('markdown')){
          const view=leaf.view;
          if(view.file===f&&view.getMode?.()==='source'&&view.editor&&normalized(view.editor.getValue())!==normalized(original))return f;
        }
        if(await this.app.vault.read(f)!==original)throw Error('A nota foi editada. Tente atualizar novamente.');
        await this.app.vault.trash(f,false);
        await this.persist({...doc,notePath:null});
        return null;
      }
      if(cleaned!==original)await this.app.vault.process(f,text=>updateNote(text,doc));
      return f;
    }
    if(f&&!recover){
      await this.app.vault.process(f,text=>updateNote(text,doc));return f;
    }
    const chosen=this.availableNotePath(doc.pdfPath);
    const copy={...doc,notePath:chosen};
    // Persist the chosen path first: a failed create can safely retry without losing highlights.
    await this.persist(copy);
    return this.app.vault.create(chosen,newNote(copy));
  }
  availableNotePath(pdfPath,current=null){
    const base=notePath(pdfPath);
    let path=base;
    for(let n=2;path!==current&&this.app.vault.getAbstractFileByPath(path);n++){
      path=base.replace(/\.md$/,` (${n}).md`);
    }
    return path;
  }
  indexPdfTags(file){
    if(!isPdf(file)||!this.recordsReady||this.writing.has(file.path))return;
    this.fire(async()=>{
      try{await this.pdfTags.read(file);}
      catch(error){console.debug('PDF Marcações: metadados indisponíveis em '+file.path,error.message);}
    });
  }
  editPdfTags(path,edits,expectedFile){
    return this.run(async()=>{
      const file=this.app.vault.getAbstractFileByPath(path);
      if(!isPdf(file)||(expectedFile&&file!==expectedFile))throw Error('O PDF não está mais disponível.');
      this.writing.add(path);
      try{return await this.pdfTags.edit(file,edits);}
      finally{this.writing.delete(path);}
    });
  }
  editPdfTagsBatch(entries,onProgress){
    return this.run(async()=>{
      const jobs=entries.map(entry=>{
        const file=this.app.vault.getAbstractFileByPath(entry.path);
        return {...entry,file:isPdf(file)?file:null};
      });
      for(const {path} of jobs)this.writing.add(path);
      try{return await this.pdfTags.editBatch(jobs,onProgress);}
      finally{for(const {path} of jobs)this.writing.delete(path);}
    });
  }
  async syncPdfTags(doc,restoreTags=[]){
    if(!this.pdfTags)return;
    const file=this.app.vault.getAbstractFileByPath(doc.pdfPath);
    if(!isPdf(file))return;
    const path=file.path;
    this.writing.add(path);
    try{await this.pdfTags.write(file,{highlightTags:documentTags(doc),restoreTags});}
    catch(error){new Notice('As tags das marcações foram salvas. Não foi possível gravá-las no PDF. '+error.message,9000);}
    finally{this.writing.delete(path);}
  }
  async saveChanges(doc,repaint=false,forcePdfTags=false,restoreTags=[]){
    const before=documentTags(this.find(doc.pdfPath));
    const tagsChanged=JSON.stringify(before)!==JSON.stringify(documentTags(doc));
    await this.persist(doc);
    if(repaint)this.paint();
    try{await this.syncNote(doc);}
    finally{
      if(forcePdfTags||tagsChanged)await this.syncPdfTags(doc,restoreTags);
    }
  }
  documentForPdf(path){
    const pdf=this.app.vault.getAbstractFileByPath(path);
    if(!(pdf instanceof TFile)||pdf.extension.toLowerCase()!=='pdf')throw Error('O PDF não está mais disponível.');
    return clone(this.find(path)||{schema:1,id:uuid(),pdfPath:path,notePath:null,highlights:[]});
  }
  async addSection(path,title,parentId=null,activate=true){
    const name=sectionTitle(title);
    const doc=this.documentForPdf(path);
    doc.sections??=[];
    if(parentId&&!doc.sections.some(s=>s.id===parentId&&!s.parentId))throw Error('Escolha uma seção principal.');
    let section=siblingWithName(doc.sections,name,parentId);
    if(!section){section={id:uuid(),name,parentId};doc.sections.push(section);}
    if(activate)doc.activeSectionId=section.id;
    await this.saveChanges(doc);
    return section.id;
  }
  async renameSection(path,id,title){
    const doc=this.documentForPdf(path);
    const section=doc.sections?.find(s=>s.id===id);
    if(!section)throw Error('A seção já não está disponível.');
    const name=sectionTitle(title);
    const match=siblingWithName(doc.sections,name,section.parentId||null);
    if(match&&match.id!==id)throw Error('Já existe uma seção com esse nome neste nível.');
    section.name=name;
    await this.saveChanges(doc);
  }
  async moveSection(path,id,direction){
    const doc=this.documentForPdf(path);
    const section=doc.sections?.find(s=>s.id===id);
    if(!section)throw Error('A seção já não está disponível.');
    const siblings=doc.sections.filter(s=>(s.parentId||null)===(section.parentId||null));
    const next=siblings[siblings.indexOf(section)+direction];
    if(!next||![-1,1].includes(direction))return;
    const a=doc.sections.indexOf(section),b=doc.sections.indexOf(next);
    [doc.sections[a],doc.sections[b]]=[next,section];
    await this.saveChanges(doc);
  }
  knownTags(extra=[]){
    const tags=new Map();
    const add=tag=>{
      const key=tagKey(tag);
      if(!tags.has(key))tags.set(key,tag.replace(/^#/,'').normalize('NFC'));
    };
    const {vault,metadataCache}=this.app;
    for(const file of vault.getMarkdownFiles()){
      const cache=metadataCache.getFileCache(file);
      if(cache)for(const tag of getAllTags(cache)||[])add(tag);
    }
    for(const doc of this.docs.values()){
      for(const mark of doc.highlights)for(const tag of mark.tags||[])add(tag);
    }
    for(const tag of extra)if(typeof tag==='string')add(tag);
    return new Map([...tags].sort(([,a],[,b])=>a.localeCompare(b,'pt-BR')));
  }
  async setTags(path,id,input){
    const doc=this.documentForPdf(path);
    const highlight=doc.highlights.find(h=>h.id===id);
    if(!highlight)throw Error('A marcação já não está disponível.');
    const previous=new Set((highlight.tags||[]).map(tagKey));
    highlight.tags=parseTags(input);
    await this.saveChanges(doc,false,true,highlight.tags.filter(tag=>!previous.has(tagKey(tag))));
  }
  async deleteSection(path,id,expected,mode,targetId=null,newTitle=null){
    const doc=this.documentForPdf(path);
    const scope=deletionScope(doc,id);
    if(scope.signature!==expected)throw Error('O conteúdo da seção mudou. Abra a lixeira novamente.');
    if(!['loose','move','delete'].includes(mode))throw Error('Escolha o destino das marcações.');
    const remaining=doc.sections.filter(s=>!scope.ids.has(s.id));
    let destination=null;
    if(mode==='move'){
      if(newTitle!==null){
        const name=sectionTitle(newTitle);
        if(siblingWithName(remaining,name,null))throw Error('Esse nome já existe. Selecione a seção na lista.');
        destination=uuid();remaining.push({id:destination,name,parentId:null});
      }else{
        if(!remaining.some(s=>s.id===targetId))throw Error('Escolha uma seção de destino disponível.');
        destination=targetId;
      }
    }
    const displaced=mode==='delete'?[]:groupHighlights(doc).filter(g=>scope.ids.has(g.section?.id)).flatMap(g=>g.marks);
    doc.sections=remaining;
    if(mode==='delete')doc.highlights=doc.highlights.filter(h=>!scope.ids.has(h.sectionId));
    else core.assignSection(doc,displaced,destination);
    if(scope.ids.has(doc.activeSectionId))doc.activeSectionId=destination;
    await this.saveChanges(doc,true);
  }
  async setSection(path,sectionId,highlightId=null){
    const doc=this.documentForPdf(path);
    if(sectionId&&!doc.sections?.some(s=>s.id===sectionId))throw Error('A seção já não está disponível.');
    if(highlightId){
      const h=doc.highlights.find(h=>h.id===highlightId);
      if(!h)throw Error('A marcação já não está disponível.');
      if((h.sectionId||null)!==(sectionId||null))core.assignSection(doc,[h],sectionId||null);
    }else doc.activeSectionId=sectionId||null;
    await this.persist(doc);
    if(highlightId)await this.syncNote(doc);
  }
  async moveHighlight(path,id,sectionId,anchorId,after){
    const doc=this.documentForPdf(path);
    if(!core.placeHighlight(doc,id,sectionId,anchorId,after))return;
    await this.persist(doc);
    await this.syncNote(doc);
  }
  async restoreReadingOrder(path,sectionId){
    const doc=this.documentForPdf(path);
    for(const mark of doc.highlights)if((mark.sectionId||null)===sectionId)delete mark.manualOrder;
    await this.persist(doc);
    await this.syncNote(doc);
  }
  async record(path,selection,color){
    if(!this.recordsReady){await this.loadRecords();this.recordsReady=true;}
    if(!COLORS.some(c=>c.id===color))throw Error('Cor inválida.');
    const doc=this.documentForPdf(path);
    const found=doc.highlights.find(h=>sameSelection(h,selection));
    if(found)found.color=color;
    else {
      const mark={...clone(selection),id:uuid(),color,created:new Date().toISOString()};
      core.assignSection(doc,[mark],doc.activeSectionId||null);
      doc.highlights.push(mark);
    }
    await this.saveChanges(doc,true);
    return this.find(path);
  }
  async remove(path,id){
    const current=this.find(path);
    if(!current?.highlights.some(h=>h.id===id))return;
    const doc=clone(current);
    doc.highlights=doc.highlights.filter(h=>h.id!==id);
    await this.saveChanges(doc,true);
  }
  async recolor(path,id,color){
    const current=this.find(path);
    if(!current||!COLORS.some(c=>c.id===color))return;
    const doc=clone(current),highlight=doc.highlights.find(h=>h.id===id);
    if(!highlight)return;
    highlight.color=color;
    await this.saveChanges(doc,true);
  }
  async openNote(path){
    return this.run(async()=>{const doc=this.find(path);const file=doc&&await this.syncNote(doc);if(file)await this.app.workspace.getLeaf('split').openFile(file);else new Notice('Faça a primeira marcação ou crie uma seção para abrir o fichamento.');});
  }
  async renamed(file,old){
    if(this.inkStore&&(isPdf(file)||file.children))await this.inkStore.rename(old,file.path);
    const movedPath=path=>path===old||path?.startsWith(old+'/')?file.path+path.slice(old.length):path;
    for(const original of [...this.docs.values()]){
      const pdfPath=movedPath(original.pdfPath);
      const notePath=movedPath(original.notePath);
      if(pdfPath===original.pdfPath&&notePath===original.notePath)continue;
      const doc={...original,pdfPath,notePath};
      if(notePath&&pdfPath!==original.pdfPath&&notePath===original.notePath){
        const note=this.app.vault.getAbstractFileByPath(notePath);
        if(note instanceof TFile&&note.extension.toLowerCase()==='md'){
          const content=await this.app.vault.read(note);
          if(content.includes('<!-- pdf-marcacoes:'+doc.id+':start -->')){
            const destination=this.availableNotePath(pdfPath,notePath);
            if(note.path!==destination)await this.app.fileManager.renameFile(note,destination);
            doc.notePath=destination;
          }else{
            // Leave a personal note occupying the old path in place.
            doc.notePath=null;
          }
        }
      }
      await this.saveChanges(doc);
    }
    if(this.pdfTags&&(isPdf(file)||file.children))await this.pdfTags.move(old,file.path);
    this.refresh();this.paint();
  }
  active(fn){const leaf=this.app.workspace.getMostRecentLeaf();const s=this.sessions.get(leaf);if(!s){new Notice('Abra um PDF no leitor nativo do Obsidian.');return;}Promise.resolve(fn(s)).catch(e=>console.error(e));}
  refresh(){
    if(this.stopped||!this.recordsReady)return;
    const leaves=new Set(this.app.workspace.getLeavesOfType('pdf'));
    for(const [leaf,s]of this.sessions)if(!leaves.has(leaf)||leaf.view.file?.path!==s.path){s.destroy();this.sessions.delete(leaf);}
    for(const leaf of leaves)if(!this.sessions.has(leaf)&&leaf.view.file?.extension.toLowerCase()==='pdf')this.sessions.set(leaf,new PDFSession(this,leaf));
    for(const s of this.sessions.values())s.paint();
  }
  paint(){for(const s of this.sessions.values())s.paint(true);}
}
class PDFSession {
  constructor(plugin,leaf){
    this.plugin=plugin;this.leaf=leaf;this.root=leaf.view.contentEl;this.path=leaf.view.file.path;this.doc=this.root.ownerDocument;this.pending=null;
    this.bar=element(this.root,'div','pdfm-toolbar');this.bar.hidden=true;this.bar.setAttribute('role','toolbar');this.bar.setAttribute('aria-label','Marcações de PDF');
    this.title=element(this.bar,'span','pdfm-title');
    this.auto=iconButton(this.bar,'zap','Marcação automática','pdfm-auto');this.auto.addEventListener('click',()=>{plugin.settings.automatic=!plugin.settings.automatic;void plugin.saveData(plugin.settings);for(const s of plugin.sessions.values())s.updateButtons();});
    iconButton(this.bar,'tag','Tags do PDF','pdfm-file-tags').onclick=()=>this.openFileTags();
    const note=iconButton(this.bar,'file-text','Abrir nota');note.addEventListener('click',()=>void plugin.openNote(this.path).catch(()=>{}));
    const manage=iconButton(this.bar,'list','Marcações salvas');manage.addEventListener('click',()=>new Highlights(plugin.app,plugin,this.path).open());
    this.status=element(this.bar,'span','pdfm-status','Selecione texto e use o botão direito para escolher a cor.');this.status.setAttribute('role','status');
    this.updateButtons();
    this.touchMode=!!Platform?.isMobile;
    this.onPointerUp=e=>{
      if(this.ink.enabled||this.bar.contains(e.target)||e.button>0)return;
      if(e.pointerType==='touch')this.touchMode=true;
      if(this.touchMode){
        const tap=this.tapStart;this.tapStart=null;
        if(tap&&tap.id===e.pointerId&&e.timeStamp-tap.time<450&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<9){
          const hits=tap.hits.length?tap.hits:this.markedAt(e);
          if(hits.length){this.showEditor(hits);return;}
        }
        this.scheduleTouchPalette();
      }
      else this.captureAndAuto(e);
    };
    this.onKey=e=>{if(!this.ink.enabled&&(e.key==='Shift' || (e.shiftKey&&e.key.startsWith('Arrow'))))this.captureAndAuto();};
    this.onDismiss=e=>{
      if(this.ink.enabled||this.sectionDialog)return;
      if(this.palette?.contains(e.target))return;
      this.pressedSelection=null;
      clearTimeout(this.captureTimer);
      if(this.root.contains(e.target)){
        if(e.pointerType==='touch')this.touchMode=true;
        else if(e.pointerType==='mouse')this.touchMode=false;
        if(this.touchMode&&!this.bar.contains(e.target)){
          if(this.editing||this.sectionPanel||this.sectionSelection)this.hidePalette();
          this.touchClickHandled=true;
          this.tapStart=e.isPrimary!==false
            ?{id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,hits:this.markedAt(e)}:null;
          return;
        }
      }
      this.hidePalette();
    };
    this.onSelectionChange=()=>{if(this.touchMode)this.scheduleTouchPalette();};
    this.cancelTap=()=>{this.tapStart=null;};
    // Some WebViews hand the pointer stream to native text selection before pointerup.
    this.onTouchStart=e=>{
      const t=e.touches[0];
      this.nativeTap=null;
      if(this.ink.enabled||e.touches.length!==1||this.bar.contains(e.target))return;
      this.touchMode=true;
      this.touchSelecting=true;
      clearTimeout(this.wordTimer);
      const hits=this.markedAt({target:e.target,clientX:t.clientX,clientY:t.clientY});
      if(hits.length)this.nativeTap={id:t.identifier,x:t.clientX,y:t.clientY,time:e.timeStamp,hits};
    };
    this.onTouchMove=e=>{
      const tap=this.nativeTap,t=e.touches[0];
      if(tap&&(e.touches.length!==1||Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>=9))this.nativeTap=null;
    };
    this.onTouchEnd=e=>{
      if(this.touchSelecting&&!e.touches.length){
        this.touchSelecting=false;
        this.scheduleTouchPalette();
      }
      const tap=this.nativeTap;this.nativeTap=null;
      if(!tap||this.editing||e.touches.length||e.timeStamp-tap.time>=450)return;
      const t=Array.from(e.changedTouches).find(t=>t.identifier===tap.id);
      if(t&&Math.hypot(t.clientX-tap.x,t.clientY-tap.y)<9)this.showEditor(tap.hits);
    };
    this.cancelNativeTap=()=>{this.nativeTap=null;};
    const touchListeners={touchstart:this.onTouchStart,touchmove:this.onTouchMove,touchend:this.onTouchEnd,touchcancel:e=>{
      this.cancelNativeTap();this.touchSelecting=!!e.touches.length;this.scheduleTouchPalette();
    }};
    this.onPointerMove=e=>{
      const tap=this.tapStart;
      if(tap&&e.pointerId===tap.id&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>=9)this.cancelTap();
    };
    this.onClick=e=>{
      if(this.ink.enabled||this.bar.contains(e.target)||!this.touchMode)return;
      const handled=this.touchClickHandled;this.touchClickHandled=false;
      if(handled||!e.detail)return;
      const hits=this.markedAt(e);
      if(hits.length)this.showEditor(hits);
    };
    this.onEscape=e=>{if(e.key==='Escape'&&!this.sectionDialog){clearTimeout(this.captureTimer);this.hidePalette();}};
    this.onScroll=e=>{if(this.palette?.contains(e.target))return;this.cancelTap();this.cancelNativeTap();if(!this.touchMode)this.hidePalette();};
    this.onContext=e=>{
      if(this.bar.contains(e.target)||!e.target.closest?.('.pdfViewer .page'))return;
      clearTimeout(this.captureTimer);
      const isMouseButton=e.pointerType==='mouse'&&e.button===2;
      if(!isMouseButton&&(this.touchMode||e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents)){
        this.touchMode=true;
        // Leave the native selection and its drag handles under the WebView's control.
        e.stopImmediatePropagation();
        this.scheduleTouchPalette();
        return;
      }
      e.preventDefault();e.stopImmediatePropagation();
      const hits=this.markedAt(e);
      this.touchMode=false;
      const position={x:e.clientX,y:e.clientY};
      if(hits.length){this.showEditor(hits,position);return;}
      const selection=this.capture();
      if(selection){this.showPalette(selection,position);return;}
      this.hidePalette();
      const box=element(this.doc.body,'div','pdfm-palette');
      this.palette=box;
      box.setAttribute('role','group');box.setAttribute('aria-label','Escolher cor');
      const row=element(box,'div','pdfm-tools');
      for(const color of COLORS){
        const button=swatch(row,color,'Usar cor');
        button.setAttribute('aria-pressed',String(color.id===this.plugin.settings.color));
        button.onclick=()=>{
          this.chooseColor(color.id);
          this.hidePalette();
        };
      }
      placePalette(box,position.x,position.y);
      row.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    };
    const Win=this.doc.defaultView;
    this.listeners=new Win.AbortController();
    const signal=this.listeners.signal;
    this.ink=new InkController(this,{element,iconButton,swatch,android:Platform?.isAndroidApp},signal);
    for(const [type,listener] of Object.entries(touchListeners)){
      this.root.addEventListener(type,listener,{capture:true,passive:true,signal});
    }
    for(const [type,listener] of Object.entries({
      pointerup:this.onPointerUp,pointermove:this.onPointerMove,click:this.onClick,
      scroll:this.onScroll,contextmenu:this.onContext
    }))this.root.addEventListener(type,listener,{capture:true,signal});
    this.root.addEventListener('keyup',this.onKey,{signal});
    this.root.addEventListener('pointercancel',this.cancelTap,{signal});
    this.doc.addEventListener('selectionchange',this.onSelectionChange,{signal});
    this.doc.addEventListener('pointerdown',this.onDismiss,{capture:true,signal});
    this.doc.addEventListener('keydown',this.onEscape,{signal});
    const inkLayers='.pdfm-ink,.pdfm-ink-live,.pen-tip-preview';
    const ownLayers='.pdfm-toolbar,.pdfm-layer,'+inkLayers;
    this.observer=new Win.MutationObserver(records=>{
      for(const record of records){
        if(record.target.closest?.(ownLayers))continue;
        if(record.type==='childList' && [...record.addedNodes,...record.removedNodes]
          .every(node=>node.matches?.(inkLayers)))continue;
        this.schedulePaint();
        break;
      }
    });
    this.observer.observe(this.root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-page-number','data-main-rotation','style']});
    this.resize=new Win.ResizeObserver(()=>this.schedulePaint());this.resize.observe(this.root);
    this.paint();
  }
  hidePalette(){clearTimeout(this.wordTimer);this.lookup=null;this.sectionPanel=null;this.sectionSelection=null;this.palette?.remove();this.palette=null;this.editing=false;this.bar.classList.remove('pdfm-selecting');this.pressedSelection=null;}
  markedAt(event){
    const page=event.target.closest?.('.pdfViewer .page')||
      this.doc.elementsFromPoint(event.clientX,event.clientY).map(el=>el.closest('.pdfViewer .page')).find(el=>el&&this.root.contains(el));
    if(!page||!this.root.contains(page))return [];
    const ids=new Set();
    for(const mark of page.querySelectorAll('.pdfm-mark')){
      const r=mark.getBoundingClientRect();
      if(event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom)ids.add(mark.dataset.highlightId);
    }
    return (this.plugin.find(this.path)?.highlights||[]).filter(h=>ids.has(h.id));
  }
  showEditor(hits,position=null){
    clearTimeout(this.captureTimer);this.hidePalette();this.pending=null;
    this.editing=true;
    const box=element(position?this.doc.body:this.bar,'div','pdfm-palette pdfm-edit');
    const row=element(box,'div','pdfm-tools');
    this.palette=box;if(!position)this.bar.classList.add('pdfm-selecting');
    box.setAttribute('role','toolbar');box.setAttribute('aria-label','Editar marcação salva');
    let selected=hits[hits.length-1];
    if(hits.length>1){
      const list=element(row,'select','pdfm-overlaps');list.setAttribute('aria-label','Escolher marcação sobreposta');
      for(const [i,h] of hits.entries()){
        const color=COLORS.find(c=>c.id===h.color);
        const option=element(list,'option','',(i+1)+' · '+(color?.label||'')+' · '+h.text.slice(0,40));
        option.value=h.id;
      }
      list.value=selected.id;list.onchange=()=>{selected=hits[list.selectedIndex];refresh();this.updateLookup(selected.text,false);};
    }
    const apply=action=>{
      if(this.palette!==box)return;
      const id=selected.id;
      this.doc.getSelection()?.removeAllRanges();this.hidePalette();
      this.plugin.fire(()=>action(id));
    };
    const buttons=COLORS.map(color=>{
      const button=swatch(row,color,'Trocar cor para');
      button.onclick=()=>apply(id=>this.plugin.recolor(this.path,id,color.id));
      return button;
    });
    const refresh=()=>buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(COLORS[i].id===selected.color)));
    refresh();
    for(const [mode,title] of [['section','Alterar seção'],['tags','Editar tags']]){
      iconButton(row,mode==='tags'?'tag':'folder',title).onclick=()=>this.openDetails(selected.id,mode);
    }
    const del=iconButton(row,'trash-2','Excluir marcação','pdfm-danger');
    del.onclick=()=>apply(id=>this.plugin.remove(this.path,id));
    this.addLookup(box,row,()=>selected.text);
    this.updateLookup(selected.text,false);
    if(position){placePalette(box,position.x,position.y);buttons.find(b=>b.getAttribute('aria-pressed')==='true')?.focus({preventScroll:true});}
  }
  openDetails(id,mode){
    clearTimeout(this.captureTimer);
    this.hidePalette();
    this.doc.getSelection()?.removeAllRanges();
    new MarkDetails(this.plugin.app,this.plugin,this.path,id,mode).open();
  }
  openFileTags(){
    clearTimeout(this.captureTimer);
    this.pending=null;
    this.hidePalette();
    this.doc.getSelection()?.removeAllRanges();
    this.ink.showSettings(false);
    new PdfFileTags(this.plugin,this.path).open();
  }
  scheduleTouchPalette(){
    clearTimeout(this.captureTimer);
    if(this.ink.enabled)return;
    this.captureTimer=setTimeout(()=>{
      if(this.editing||this.sectionPanel)return;
      const sel=this.doc.getSelection();
      const inViewer=node=>(node?.nodeType===1?node:node?.parentElement)?.closest('.pdfViewer');
      const viewer=inViewer(sel?.anchorNode);
      if(sel&&!sel.isCollapsed&&viewer&&this.root.contains(viewer)&&inViewer(sel.focusNode)===viewer){
        const range=this.capture();
        const hits=range&&(this.plugin.find(this.path)?.highlights||[]).filter(h=>sameSelection(h,range));
        if(hits?.length&&!this.tapStart)this.showEditor(hits);
        else if(this.palette?.parentNode!==this.bar)this.showPalette(null,null,true);
        if(!this.editing)this.updateLookup(range?.text,true);
      }else if(!this.pressedSelection&&!this.sectionSelection){
        this.pending=null;
        this.hidePalette();
      }
    },70);
  }
  async copySelection(selection){
    try{await this.doc.defaultView.navigator.clipboard.writeText(selection.text);this.status.textContent='Texto copiado.';this.hidePalette();}
    catch(e){new Notice('Não foi possível copiar o texto. Use Ctrl+C com a seleção ativa.');}
  }
  addLookup(box,row,getText){
    const button=iconButton(row,'languages','Traduzir para português','pdfm-translate');
    const output=element(box,'div','pdfm-translation');
    output.setAttribute('role','status');output.hidden=true;
    this.lookup={button,output,text:null};
    button.onclick=()=>{
      if(this.palette!==box)return;
      this.updateLookup(getText(),false);
      void this.runLookup(this.lookup);
    };
  }
  updateLookup(raw,automatic){
    const text=raw?.trim()||'';
    if(!this.lookup)return;
    clearTimeout(this.wordTimer);
    if(text!==this.lookup.text){
      const {button,output}=this.lookup;
      this.lookup={button,output,text};
      output.hidden=true;output.parentElement.classList.remove('pdfm-translation-open');
      output.textContent='';button.disabled=!text;
    }
    const lookup=this.lookup;
    if(automatic&&!lookup.started&&!this.touchSelecting&&this.plugin.settings.translateWords&&text&&text.length<=100&&!/\s/u.test(text)){
      this.wordTimer=setTimeout(()=>void this.runLookup(lookup),this.touchMode?1000:650);
    }
  }
  async runLookup(lookup){
    if(!lookup?.text||this.lookup!==lookup||lookup.running)return;
    clearTimeout(this.wordTimer);
    const {text,button,output}=lookup;
    output.hidden=false;output.parentElement.classList.add('pdfm-translation-open');
    fitPalette(output.parentElement);
    if(text.length>1200){output.textContent='Selecione um trecho de até 1.200 caracteres para traduzir.';return;}
    output.textContent='Traduzindo…';lookup.running=true;lookup.started=true;button.disabled=true;
    try{
      const translated=await this.plugin.translate(text);
      if(this.lookup===lookup)output.textContent=translated;
    }catch(error){
      if(this.lookup===lookup){
        if(error.retryAt){
          const minutes=Math.max(1,Math.ceil((error.retryAt-Date.now())/60000));
          output.textContent='Consulta no leitor em pausa por cerca de '+minutes+' min. ';
          const link=element(output,'a','external-link','Abrir no Google Tradutor');
          link.href='https://translate.google.com/?'+new URLSearchParams({sl:'auto',tl:'pt',text,op:'translate'});
          link.target='_blank';link.rel='noopener noreferrer';
        }else output.textContent='Google Tradutor indisponível. Confira a conexão e toque em Traduzir para tentar novamente.';
      }
    }finally{
      lookup.running=false;
      if(this.lookup===lookup){
        button.disabled=false;
        fitPalette(output.parentElement);
      }
    }
  }
  showPalette(selection,position,docked=false,automaticId=null){
    if(this.destroyed||(this.touchMode&&!docked))return;
    this.hidePalette();const box=element(docked?this.bar:this.doc.body,'div','pdfm-palette');this.palette=box;
    box.setAttribute('role','toolbar');box.setAttribute('aria-label','Marcar ou copiar seleção');
    if(docked)this.bar.classList.add('pdfm-selecting');
    const pick=()=>this.palette!==box?null:docked?(this.capture()||this.pressedSelection||this.sectionSelection):selection;
    box.addEventListener('pointerdown',e=>{
      if(e.target.closest('.pdfm-section-panel'))return;
      if(docked)this.pressedSelection=this.capture()||this.sectionSelection;
      e.preventDefault();
    });
    box.addEventListener('pointercancel',()=>{this.pressedSelection=null;if(docked)this.scheduleTouchPalette();});
    const row=element(box,'div','pdfm-tools');
    for(const color of COLORS){
      const b=swatch(row,color,'Marcar em');
      b.onclick=()=>{
        const chosen=pick();
        if(!chosen)return;
        this.chooseColor(color.id);
        void this.commit(color.id,chosen);
      };
    }
    const copy=iconButton(row,'copy','Copiar','pdfm-copy');copy.onclick=()=>{const chosen=pick();if(chosen)void this.copySelection(chosen);};
    const sections=iconButton(row,'folder-tree','Seção','pdfm-sections');
    sections.setAttribute('aria-expanded','false');
    const openSections=()=>{
      if(this.sectionPanel||this.palette!==box)return;
      const captured=pick();
      if(!captured)return;
      this.sectionSelection=captured;
      this.sectionPanel=element(box,'div','pdfm-section-panel');
      box.classList.add('pdfm-sections-open');
      sections.setAttribute('aria-expanded','true');
      this.drawSectionPanel(automaticId);
    };
    sections.onpointerenter=e=>{if(e.pointerType==='mouse')openSections();};
    sections.onclick=openSections;
    this.addLookup(box,row,()=>pick()?.text);
    this.updateLookup((selection||this.capture())?.text,true);
    if(docked)return;
    const rect=this.doc.getSelection()?.rangeCount?this.doc.getSelection().getRangeAt(0).getBoundingClientRect():null;
    placePalette(box,position?.x??rect?.left??20,position?.y??rect?.bottom??20);
  }
  drawSectionPanel(automaticId){
    const panel=this.sectionPanel;
    panel.replaceChildren();
    const doc=this.plugin.find(this.path);
    const active=doc?.sections?.find(s=>s.id===doc.activeSectionId);
    const header=element(panel,'div','pdfm-panel-heading');
    element(header,'strong','','Seção da marcação');
    const close=iconButton(header,'check','Concluir');
    close.onclick=()=>{
      panel.remove();this.sectionPanel=null;
      this.palette?.classList.remove('pdfm-sections-open');
      const toggle=this.palette?.querySelector('.pdfm-sections');
      toggle?.setAttribute('aria-expanded','false');toggle?.focus({preventScroll:true});
    };
    const select=sectionOptions(panel,doc,active?.id,'Destino da marcação');
    const run=(operation,changeDestination=false)=>{
      if(panel.inert)return;
      panel.inert=true;
      this.plugin.fire(async()=>{
        try{
          await operation();
          if(automaticId&&changeDestination)await this.plugin.setSection(this.path,this.plugin.find(this.path)?.activeSectionId,automaticId);
          if(this.sectionPanel===panel)this.drawSectionPanel(automaticId);
        }finally{panel.inert=false;}
      });
    };
    select.onchange=()=>{const id=select.value;run(()=>this.plugin.setSection(this.path,id),true);};
    sectionControls(panel,doc,active,{
      create:(title,parent)=>run(()=>this.plugin.addSection(this.path,title,parent),true),
      rename:(id,title)=>run(()=>this.plugin.renameSection(this.path,id,title)),
      move:(id,step)=>run(()=>this.plugin.moveSection(this.path,id,step)),
      fit:()=>fitPalette(panel.parentElement),
      remove:id=>{
        if(this.sectionDialog)return;
        this.sectionDialog=new DeleteSection(this.plugin.app,this.plugin,this.path,deletionScope(doc,id),()=>{
          this.sectionDialog=null;
          if(!this.destroyed&&this.sectionPanel===panel)this.drawSectionPanel(automaticId);
        });
        this.sectionDialog.open();
      }
    });
  }
  chooseColor(id){
    this.plugin.settings.color=id;
    this.plugin.fire(()=>this.plugin.saveData(this.plugin.settings));
    for(const session of this.plugin.sessions.values())session.updateButtons();
  }
  updateButtons(){
    const color=colorFor(this.plugin.settings.color);
    this.title.style.setProperty('--pdfm-color',color.hex);
    this.title.title='Cor atual: '+color.label+'. Escolha as cores com o botão direito no PDF.';
    this.auto.setAttribute('aria-pressed',String(this.plugin.settings.automatic));
  }
  rotation(page){
    const host=this.leaf.view.viewer?.child?.pdfViewer;
    const viewer=host?.pdfViewer||host;
    const pv=viewer?.getPageView?.(Number(page.dataset.pageNumber)-1);
    const raw=pv?.viewport?.rotation ?? page.querySelector('.textLayer')?.dataset.mainRotation ?? 0;
    return Number(raw)||0;
  }
  capture(){
    const sel=this.doc.getSelection();if(!sel||sel.isCollapsed||!sel.rangeCount)return null;
    const range=sel.getRangeAt(0);
    if(!this.root.contains(range.startContainer)||!this.root.contains(range.endContainer))return null;
    const parts=[];const texts=[];
    for(const page of this.root.querySelectorAll('.pdfViewer .page[data-page-number]')){
      const layer=page.querySelector('.textLayer');if(!layer||!range.intersectsNode(layer))continue;
      const local=this.doc.createRange();local.selectNodeContents(layer);
      if(layer.contains(range.startContainer))local.setStart(range.startContainer,range.startOffset);
      if(layer.contains(range.endContainer))local.setEnd(range.endContainer,range.endOffset);
      const fragment=local.cloneContents();
      for(const br of fragment.querySelectorAll('br'))br.replaceWith(this.doc.createTextNode('\n'));
      const text=fragment.textContent.replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();if(!text)continue;
      const bound=page.getBoundingClientRect();if(!bound.width||!bound.height)continue;
      let rects=Array.from(local.getClientRects()).filter(r=>r.width>.5&&r.height>.5).map(r=>({x:Math.max(0,(r.left-bound.left)/bound.width),y:Math.max(0,(r.top-bound.top)/bound.height),w:Math.min(r.width/bound.width,1),h:Math.min(r.height/bound.height,1)}));
      // Browser ranges return both inline span and text rectangles; keep each visible rectangle once.
      rects=rects.filter((r,i,all)=>!all.slice(0,i).some(a=>Math.abs(a.x-r.x)<.0001&&Math.abs(a.y-r.y)<.0001&&Math.abs(a.w-r.w)<.0001&&Math.abs(a.h-r.h)<.0001));
      const rotation=this.rotation(page);rects=rects.map(r=>{const p=rotateRect(r,-rotation);return Object.fromEntries(Object.entries(p).map(([k,v])=>[k,round(v)]));});
      const prefix=this.doc.createRange();prefix.selectNodeContents(layer);prefix.setEnd(local.startContainer,local.startOffset);
      const offset=prefix.toString().replace(/\s/g,'').length;
      const host=this.leaf.view.viewer?.child?.pdfViewer;
      const pv=(host?.pdfViewer||host)?.getPageView?.(Number(page.dataset.pageNumber)-1);
      if(rects.length){parts.push({page:Number(page.dataset.pageNumber),rects,offset,readingRotation:pv?.pdfPage?.rotate||0});texts.push(text);}
    }
    return parts.length?{text:texts.join('\n\n'),parts}:null;
  }
  captureAndAuto(event){
    if(this.touchMode){this.scheduleTouchPalette();return;}
    const position=event?{x:event.clientX,y:event.clientY}:null;
    clearTimeout(this.captureTimer);
    this.captureTimer=setTimeout(async()=>{
      const picked=this.capture();this.pending=picked;
      if(!picked){this.hidePalette();return;}
      this.status.textContent='Seleção pronta. Escolha uma cor ou copie o texto.';
      let automaticId=null;
      if(this.plugin.settings.automatic){
        await this.commit(this.plugin.settings.color);
        automaticId=this.plugin.find(this.path)?.highlights.find(h=>sameSelection(h,picked))?.id;
      }
      this.showPalette(picked,position,false,automaticId);
    },30);
  }
  commit(color,selected){
    const selection=selected||this.capture()||this.pending;if(!selection){this.status.textContent='Cor escolhida. Selecione texto no PDF.';return Promise.resolve();}
    this.hidePalette();
    this.pending=null;this.doc.getSelection()?.removeAllRanges();this.status.textContent='Salvando…';
    return this.plugin.run(async()=>{await this.plugin.record(this.path,selection,color);this.status.textContent='Marcação e nota salvas.';}).catch(()=>{this.pending=selection;this.status.textContent='Falha ao salvar. Tente novamente; dados já gravados são preservados.';});
  }
  schedulePaint(){if(this.frame)return;this.frame=this.doc.defaultView.requestAnimationFrame(()=>{this.frame=null;this.paint();});}
  setToolbarHost(right){
    const toolbar=right?.closest('.pdf-toolbar');
    if(this.hostRight===right&&this.hostToolbar===toolbar)return;
    this.hostRight?.classList.remove('pdfm-host-right');
    this.hostToolbar?.classList.remove('pdfm-host-toolbar');
    this.hostRight=right;
    this.hostToolbar=toolbar;
    right?.classList.add('pdfm-host-right');
    toolbar?.classList.add('pdfm-host-toolbar');
  }
  paint(force=false){
    const toolbarRight=this.root.querySelector('.pdf-toolbar:not(.pdf-findbar) .pdf-toolbar-right');
    this.setToolbarHost(toolbarRight);
    if(toolbarRight){
      if(this.bar.parentElement!==toolbarRight)toolbarRight.appendChild(this.bar);
      this.bar.classList.remove('pdfm-mobile-toolbar');
      this.bar.hidden=false;
    }else{
      // Mobile uses a different PDF reader layout and has no desktop toolbar.
      // Keep the same actions available immediately above the document.
      if(this.bar.parentElement!==this.root)this.root.prepend(this.bar);
      this.bar.classList.add('pdfm-mobile-toolbar');
      this.bar.hidden=false;
    }
    const record=this.plugin.find(this.path);
    this.upgradeReadingOrder(record);
    for(const page of this.root.querySelectorAll('.pdfViewer .page[data-page-number]')){
      const rotation=this.rotation(page);
      const pageNumber=Number(page.dataset.pageNumber);
      this.ink.paint(page,pageNumber,rotation);
      let layer=page.querySelector(':scope > .pdfm-layer');
      const last=layer?.pdfmPaint;
      if(!force&&last?.page===pageNumber&&last.rotation===rotation&&last.highlights===record?.highlights)continue;
      if(!layer){
        layer=element(page,'div','pdfm-layer');
        layer.setAttribute('aria-hidden','true');
      }
      layer.replaceChildren();
      layer.pdfmPaint={page:pageNumber,rotation,highlights:record?.highlights};
      for(const h of record?.highlights||[])for(const part of h.parts)if(part.page===pageNumber)for(const raw of part.rects){
        const rect=rotateRect(raw,rotation);const mark=element(layer,'span','pdfm-mark');mark.dataset.highlightId=h.id;const c=colorFor(h.color);
        Object.assign(mark.style,{left:rect.x*100+'%',top:rect.y*100+'%',width:rect.w*100+'%',height:rect.h*100+'%',backgroundColor:c.hex});
      }
    }
  }
  upgradeReadingOrder(record){
    if(!record||this.upgrading)return;
    const updates=[];
    for(const h of record.highlights){
      const part=h.parts[0];if(Number.isFinite(part.offset))continue;
      const page=this.root.querySelector(`.page[data-page-number="${Number(part.page)}"]`),layer=page?.querySelector('.textLayer');
      if(!layer?.textContent)continue;
      const haystack=layer.textContent.replace(/\s/g,''),needle=h.text.replace(/\s/g,'');
      // Only migrate a uniquely identified selection; never guess or change saved text/geometry.
      const offset=haystack.indexOf(needle);
      if(offset>=0&&haystack.indexOf(needle,offset+1)<0)updates.push({id:h.id,offset});
    }
    if(!updates.length)return;
    this.upgrading=true;
    this.plugin.fire(async()=>{
      try{const latest=clone(this.plugin.find(this.path));for(const u of updates){const h=latest.highlights.find(h=>h.id===u.id);if(h)h.parts[0].offset=u.offset;}
        await this.plugin.persist(latest);await this.plugin.syncNote(latest);
      }finally{this.upgrading=false;}
    });
  }
  destroy(){
    this.destroyed=true;
    this.listeners.abort();
    this.ink.destroy();
    this.sectionDialog?.close();
    this.hidePalette();
    this.observer.disconnect();
    this.resize.disconnect();
    clearTimeout(this.captureTimer);
    if(this.frame)this.doc.defaultView.cancelAnimationFrame(this.frame);
    this.setToolbarHost(null);
    this.bar.remove();
    for(const layer of this.root.querySelectorAll('.pdfm-layer'))layer.remove();
  }
}
class DeleteSection extends Modal {
  constructor(app,plugin,path,scope,closed){
    super(app);Object.assign(this,{plugin,path,removal:scope,onFinished:closed});
  }
  onOpen(){
    const doc=this.plugin.find(this.path);
    const root=this.contentEl;
    const {section}=this.removal;
    const parent=doc?.sections?.find(s=>s.id===section.parentId);
    if(!parent){
      this.showConfirmation(root,this.removal,doc);
      return;
    }
    const parentScope=deletionScope(doc,parent.id);
    element(root,'h2','','O que você quer excluir?');
    const layout=element(root,'div','pdfm-details-form');
    const label=element(layout,'label','','Escolha o que excluir');
    const select=element(label,'select');
    element(select,'option','','Escolha uma opção…').value='';
    element(select,'option','','Apenas a subseção “'+section.name+'”').value=section.id;
    element(select,'option','','A seção “'+parent.name+'” com todas as subseções').value=parent.id;
    const details=element(layout,'div');
    const cancel=element(layout,'button','','Cancelar');
    cancel.type='button';cancel.onclick=()=>this.close();
    select.onchange=()=>{
      details.replaceChildren();
      cancel.hidden=!!select.value;
      if(select.value)this.showConfirmation(details,select.value===parent.id?parentScope:this.removal,doc);
    };
  }
  showConfirmation(root,scope,doc){
    const {section,ids,count,signature}=scope;
    const kind=section.parentId?'subseção':'seção';
    element(root,root===this.contentEl?'h2':'h3','','Excluir '+kind+' “'+section.name+'”?');
    const nested=ids.size-1;
    if(nested)element(root,'p','','A exclusão inclui '+nested+(nested===1?' subseção.':' subseções.'));
    const form=element(root,'form','pdfm-details-form');
    let action,select,title;
    if(count){
      const label=element(form,'label','',count===1?'O que fazer com a marcação?':'O que fazer com as '+count+' marcações?');
      action=element(label,'select');
      for(const [value,text] of [['loose','Deixar soltas no início do fichamento'],['move','Realocar para outra seção'],['delete','Excluir as marcações do PDF e do fichamento']]){
        element(action,'option','',text).value=value;
      }
      const destination=element(form,'div','pdfm-destination');
      const field=element(destination,'label','','Seção de destino');
      select=element(field,'select');
      for(const entry of sectionOutline(doc.sections)){
        if(!ids.has(entry.section.id))element(select,'option','',entry.label).value=entry.section.id;
      }
      element(select,'option','','Criar nova seção…').value='new';
      const name=element(destination,'label','','Nome da nova seção');
      title=element(name,'input');
      const refresh=()=>{
        destination.hidden=action.value!=='move';
        name.hidden=destination.hidden||select.value!=='new';
        title.disabled=name.hidden;title.required=!name.hidden;
      };
      action.onchange=select.onchange=refresh;refresh();
    }else element(form,'p','','Esta '+kind+' não contém marcações.');
    if(ids.size===doc.sections.length&&count===doc.highlights.length)
      element(form,'small','','Se o fichamento ficar vazio, a nota automática irá para a lixeira do cofre.');
    const footer=element(form,'div','pdfm-dialog-actions');
    const cancel=element(footer,'button','','Cancelar');cancel.type='button';cancel.onclick=()=>this.close();
    const submit=element(footer,'button','mod-warning','Excluir '+kind);submit.type='submit';
    form.onsubmit=e=>{
      e.preventDefault();if(submit.disabled)return;
      const mode=action?.value||'loose',target=select?.value;
      submit.disabled=true;this.contentEl.inert=true;
      this.plugin.fire(async()=>{
        try{
          await this.plugin.deleteSection(this.path,section.id,signature,mode,target,mode==='move'&&target==='new'?title.value:null);
          this.close();
        }finally{submit.disabled=false;this.contentEl.inert=false;}
      });
    };
  }
  onClose(){this.contentEl.empty();this.onFinished();}
}
class PdfFileTags extends Modal {
  constructor(plugin,path){
    super(plugin.app);Object.assign(this,{plugin,path});
  }
  async onOpen(){
    const root=this.contentEl;
    element(root,'h2','','Tags do PDF');
    element(root,'div','pdfm-file-title',this.path.split('/').pop());
    const status=element(root,'div','pdfm-file-status','Carregando tags…');
    status.setAttribute('role','status');
    try{
      await this.plugin.chain;
      if(this.closed)return;
      const file=this.plugin.app.vault.getAbstractFileByPath(this.path);
      if(!isPdf(file))throw Error('O PDF não está mais disponível.');
      const {tags,external,known}=await this.plugin.pdfTags.editorState(file);
      if(this.closed)return;
      status.textContent=external?'As tags ficam no catálogo do Painel. O arquivo original será preservado.':'As marcações e o fichamento permanecem como estão.';
      const layout=element(root,'div','pdfm-details-form');
      const form=element(layout,'form','pdfm-tag-editor');
      form.id='pdfm-file-'+uuid();
      const readTags=tagEditor(form,tags,this.plugin.knownTags(known),'Tags do arquivo');
      const footer=element(form,'div','pdfm-dialog-actions');
      const cancel=element(footer,'button','','Cancelar');
      cancel.type='button';
      cancel.onclick=()=>this.close();
      const save=element(footer,'button','mod-cta','Salvar');
      save.type='submit';
      form.onsubmit=async e=>{
        e.preventDefault();
        if(save.disabled||this.closed)return;
        const input=readTags();
        if(input===null)return;
        const edits=fileTagEdits(tags,input);
        if(!edits.length){this.close();return;}
        layout.inert=save.disabled=true;
        save.textContent='Salvando…';
        try{
          const storage=await this.plugin.editPdfTags(this.path,edits,file);
          if(!this.closed)this.close();
          new Notice(storage==='catalog'?'Tags salvas no catálogo do Painel. O PDF foi preservado.':'Tags gravadas no PDF.');
        }catch(error){
          if(!this.closed){
            status.textContent=error.message;
            layout.inert=save.disabled=false;
            save.textContent='Salvar';
          }
        }
      };
    }catch(error){
      if(!this.closed)status.textContent='Não foi possível carregar as tags. '+error.message;
    }
  }
  onClose(){this.closed=true;this.contentEl.empty();}
}
class MarkDetails extends Modal {
  constructor(app,plugin,path,id,mode){
    super(app);Object.assign(this,{plugin,path,id,mode});
  }
  onOpen(){
    const doc=this.plugin.find(this.path);
    const mark=doc?.highlights.find(h=>h.id===this.id);
    if(!mark){this.close();return;}
    const tags=this.mode==='tags';
    const root=this.contentEl;
    element(root,'h2','',tags?'Tags da marcação':'Mover marcação');
    element(root,'blockquote','pdfm-preview',readingText(mark.text));
    const layout=element(root,'div','pdfm-details-form');
    const form=element(layout,'form');
    form.id='pdfm-detail-'+uuid();
    let field,readTags;
    if(tags){
      form.classList.add('pdfm-tag-editor');
      readTags=tagEditor(form,mark.tags||[],this.plugin.knownTags());
    }else{
      const label=element(form,'label','','Seção ou subseção');
      const manager=element(layout,'div');
      const refresh=preferred=>{
        if(this.closed)return;
        const latest=this.plugin.find(this.path);
        const quote=latest?.highlights.find(h=>h.id===this.id);
        if(!quote){this.close();return;}
        const selected=preferred&&!latest.sections?.some(s=>s.id===preferred)?quote.sectionId:preferred;
        field?.remove();
        field=sectionOptions(label,latest,selected,'Seção ou subseção');
        const draw=()=>{
          manager.replaceChildren();
          const active=latest.sections?.find(s=>s.id===field.value);
          sectionControls(manager,latest,active,{
            create:(title,parent)=>run(()=>this.plugin.addSection(this.path,title,parent,false)),
            rename:(id,title)=>run(async()=>{await this.plugin.renameSection(this.path,id,title);return id;}),
            move:(id,step)=>run(async()=>{await this.plugin.moveSection(this.path,id,step);return id;}),
            remove:id=>{
              if(this.sectionDialog)return;
              const current=this.plugin.find(this.path);
              if(!current?.sections?.some(s=>s.id===id)){refresh(id);return;}
              const scope=deletionScope(current,id);
              this.sectionDialog=new DeleteSection(this.plugin.app,this.plugin,this.path,scope,()=>{
                this.sectionDialog=null;
                refresh(id);
              });
              this.sectionDialog.open();
            }
          });
        };
        field.onchange=draw;
        draw();
      };
      const run=operation=>{
        if(layout.inert)return;
        layout.inert=true;
        this.plugin.fire(async()=>{
          try{refresh(await operation());}finally{layout.inert=false;}
        });
      };
      refresh(mark.sectionId);
    }
    const finish=operation=>{
      if(layout.inert||this.closed)return;
      layout.inert=true;
      this.plugin.fire(async()=>{
        try{await operation();if(!this.closed)this.close();}
        finally{layout.inert=false;}
      });
    };
    const footer=tags?layout:element(layout,'div','pdfm-dialog-actions');
    if(!tags){
      const remove=element(footer,'button','pdfm-danger');
      remove.type='button';
      setIcon(element(remove,'span'),'trash-2');
      element(remove,'span','','Excluir esta marcação');
      labelControl(remove,'Excluir esta marcação');
      remove.onclick=()=>finish(()=>this.plugin.remove(this.path,this.id));
    }
    const save=iconButton(footer,'check','Salvar','mod-cta');
    save.type='submit';save.setAttribute('form',form.id);
    form.onsubmit=e=>{
      e.preventDefault();
      const value=tags?readTags():field.value;
      if(value===null)return;
      finish(()=>tags?this.plugin.setTags(this.path,this.id,value):this.plugin.setSection(this.path,value,this.id));
    };
  }
  onClose(){this.closed=true;this.sectionDialog?.close();this.contentEl.empty();}
}
// Obsidian scrolls the modal itself on some platforms and the content on others.
function listScroller(root){
  const win=root.ownerDocument.defaultView;
  const modal=root.closest('.modal');
  for(let el=root;el;el=el.parentElement){
    if(el.scrollHeight>el.clientHeight && /auto|scroll|overlay/.test(win.getComputedStyle(el).overflowY))return el;
    if(el===modal)break;
  }
  return modal||root;
}

class HighlightDrag {
  constructor(view,grip,row,event){
    this.view=view;
    this.grip=grip;
    this.row=row;
    this.root=view.contentEl;
    this.win=this.root.ownerDocument.defaultView;
    this.scroll=listScroller(this.root);
    this.pointer=event.pointerId;
    this.startX=event.clientX;
    this.startY=event.clientY;
    this.events=new this.win.AbortController();
    const listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:this.events.signal,capture:true});
    const track=fn=>e=>{if(e.pointerId===this.pointer)fn(e);};
    listen(this.win,'pointermove',track(e=>this.move(e)));
    listen(this.win,'pointerup',track(e=>this.end(e)));
    listen(this.win,'pointercancel',track(()=>this.cancel()));
    listen(grip,'lostpointercapture',track(()=>this.cancel()));
    listen(this.win,'blur',()=>this.cancel());
    listen(this.win,'keydown',e=>{
      if(e.key!=='Escape')return;
      e.preventDefault();e.stopImmediatePropagation();this.cancel();
    });
    listen(grip,'contextmenu',e=>e.preventDefault());
    if(grip.setPointerCapture && this.root.isConnected){
      try{grip.setPointerCapture(this.pointer);}catch{/* Window listeners still handle the drag. */}
    }
  }
  move(e){
    this.x=e.clientX;this.y=e.clientY;
    if(!this.ghost){
      if(Math.hypot(this.x-this.startX,this.y-this.startY)<5)return;
      this.targets=[...this.root.querySelectorAll('.pdfm-group,.pdfm-row')];
      this.row.classList.add('pdfm-lifted');
      this.root.classList.add('pdfm-dragging');
      const doc=this.root.ownerDocument;
      this.ghost=element(this.root.closest('dialog')||doc.body,'div','pdfm-drag-preview');
      this.ghost.setAttribute('aria-hidden','true');
      this.ghost.style.setProperty('--pdfm-color',this.row.style.getPropertyValue('--pdfm-color'));
      this.ghost.textContent=this.row.querySelector('.pdfm-quote').textContent.slice(0,96);
      this.width=this.ghost.offsetWidth;
    }
    if(!this.frame)this.frame=this.win.requestAnimationFrame(()=>this.update());
  }
  target(){
    const bounds=this.scroll.getBoundingClientRect();
    if(this.x<bounds.left||this.x>bounds.right||this.y<bounds.top||this.y>bounds.bottom)return null;
    // Split the gap between neighboring cards. Look up only nearby bounds in long lists.
    let lo=0,hi=this.targets.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      const end=this.targets[mid].getBoundingClientRect().bottom;
      const start=this.targets[mid+1].getBoundingClientRect().top;
      if(this.y<(end+start)/2)hi=mid;
      else lo=mid+1;
    }
    const el=this.targets[lo];
    if(el===this.row || !el?.isConnected)return null;
    const box=el.getBoundingClientRect();
    const heading=el.classList.contains('pdfm-group');
    return {el,heading,after:!heading && this.y>(box.top+box.bottom)/2};
  }
  update(){
    this.frame=0;
    const box=this.scroll.getBoundingClientRect();
    const edge=Math.min(64,box.height/5);
    const delta=Math.max(-1,Math.min(1,Math.max(0,this.y-box.bottom+edge)/edge-Math.max(0,box.top+edge-this.y)/edge));
    const old=this.scroll.scrollTop;
    if(delta && this.x>=box.left && this.x<=box.right){
      this.scroll.scrollTop+=Math.sign(delta)*Math.ceil(15*delta*delta);
      if(this.scroll.scrollTop!==old)this.frame=this.win.requestAnimationFrame(()=>this.update());
    }
    const hit=this.target();
    const cls=hit?.heading?'pdfm-drop-group':hit?.after?'pdfm-drop-after':'pdfm-drop-before';
    if(this.hit!==hit?.el || this.cls!==cls){
      this.hit?.classList.remove(this.cls);
      this.hit=hit?.el;this.cls=cls;
      this.hit?.classList.add(cls);
    }
    const left=Math.max(6,Math.min(this.x+12,this.win.innerWidth-this.width-6));
    const top=this.y>58?this.y-50:this.y+18;
    this.ghost.style.transform='translate3d('+left+'px,'+top+'px,0)';
  }
  end(e){
    this.x=e.clientX;this.y=e.clientY;
    const hit=this.ghost&&this.target();
    this.cancel();
    if(hit)this.view.move(this.row.dataset.id,hit.el.dataset.section||null,hit.el.dataset.id||null,hit.after);
  }
  cancel(){
    this.events.abort();
    if(this.frame)this.win.cancelAnimationFrame(this.frame);
    if(this.grip.hasPointerCapture?.(this.pointer))this.grip.releasePointerCapture(this.pointer);
    this.hit?.classList.remove(this.cls);
    this.ghost?.remove();
    this.row.classList.remove('pdfm-lifted');
    this.root.classList.remove('pdfm-dragging');
    this.view.drag=null;
  }
}

class Highlights extends Modal {
  constructor(app,plugin,path){super(app);this.plugin=plugin;this.path=path;}
  onOpen(){this.closed=false;this.render();}
  change(task,id,focus=false){
    if(this.saving||this.closed||this.drag)return;
    this.saving=true;
    this.contentEl.setAttribute('aria-busy','true');
    this.plugin.fire(async()=>{
      try{await task();}
      finally{
        this.saving=false;
        this.contentEl.removeAttribute('aria-busy');
        if(!this.closed)this.render(id,focus);
      }
    });
  }
  move(id,sectionId,anchorId,after,focus=false){
    this.change(()=>this.plugin.moveHighlight(this.path,id,sectionId,anchorId,after),id,focus);
  }
  bindGrip(grip,row){
    grip.onpointerdown=e=>{
      if(e.button!==0 || e.isPrimary===false || this.saving || this.drag)return;
      e.preventDefault();e.stopPropagation();
      this.drag=new HighlightDrag(this,grip,row,e);
    };
    grip.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const down=e.key==='ArrowDown';
      const rows=[...this.contentEl.querySelectorAll('.pdfm-row')];
      const neighbor=rows[rows.indexOf(row)+(down?1:-1)];
      if(neighbor?.dataset.section===row.dataset.section){
        this.move(row.dataset.id,row.dataset.section||null,neighbor.dataset.id,down,true);
        return;
      }
      const groups=[...this.contentEl.querySelectorAll('.pdfm-group')];
      const i=groups.findIndex(g=>g.dataset.section===row.dataset.section);
      const dest=groups[i+(down?1:-1)];
      if(!dest)return;
      const last=down?null:rows.filter(r=>r.dataset.section===dest.dataset.section).at(-1);
      this.move(row.dataset.id,dest.dataset.section||null,last?.dataset.id||null,!!last,true);
    };
  }
  render(revealId,focus=false){
    this.drag?.cancel();
    const root=this.contentEl;
    const scroll=listScroller(root);
    const offset=scroll.scrollTop;
    let moved;
    root.empty();root.classList.add('pdfm-library');
    const doc=this.plugin.find(this.path);
    const count=doc?.highlights.length||0;
    element(root,'h2','','Marcações salvas');
    const head=element(root,'div','pdfm-library-head');
    element(head,'span','pdfm-book',this.path.split('/').pop());
    element(head,'span','pdfm-count',count+(count===1?' marcação':' marcações'));
    if(!count)element(root,'p','pdfm-empty','Nenhuma marcação neste PDF.');
    const groups=groupHighlights(doc);
    for(const group of groups){
      const section=group.section?.id||'';
      let title=head;
      if(groups.length>1){
        title=element(root,'h3','pdfm-group');
        title.dataset.section=section;
        element(title,'span','',group.label);
        if(!group.marks.length)element(title,'span','pdfm-empty-target','Solte aqui');
      }
      if(group.marks.some(h=>Number.isSafeInteger(h.manualOrder))){
        const reset=iconButton(title,'list-restart','Restaurar ordem das páginas em '+group.label,'pdfm-reset-order');
        reset.onclick=()=>this.change(()=>this.plugin.restoreReadingOrder(this.path,section||null));
      }
      for(const h of group.marks){
        const row=element(root,'article','pdfm-row');
        row.dataset.id=h.id;
        row.dataset.section=section;
        const color=colorFor(h.color);
        row.style.setProperty('--pdfm-color',color.hex);
        const meta=element(row,'div','pdfm-meta');
        const grip=iconButton(meta,'grip-vertical','Arrastar para reordenar ou mudar de seção · ↑ ↓','pdfm-grip');
        this.bindGrip(grip,row);
        if(h.id===revealId)moved=grip;
        element(meta,'span','pdfm-color-name',color.label);
        element(meta,'span','','p. '+[...new Set(h.parts.map(p=>p.page))].join(', '));
        element(row,'p','pdfm-quote',readingText(h.text));
        if(h.tags?.length){
          const tags=element(row,'div','pdfm-tags');
          for(const tag of h.tags)element(tags,'span','','#'+tag);
        }
        const actions=element(row,'div','pdfm-row-actions');
        const field=element(actions,'label','pdfm-section-field','Seção ');
        const select=sectionOptions(field,doc,h.sectionId,'Seção desta citação');
        select.onchange=()=>{
          const target=select.value;
          this.change(()=>this.plugin.setSection(this.path,target,h.id),h.id);
        };
        const remove=iconButton(actions,'trash-2','Remover marcação','pdfm-remove pdfm-danger');
        remove.onclick=()=>this.change(()=>this.plugin.remove(this.path,h.id));
      }
    }
    if(doc&&!emptyRecord(doc)){
      const recover=iconButton(root,'history','Recuperar nota em uma nova cópia','pdfm-recover');
      recover.onclick=()=>this.plugin.fire(async()=>{await this.plugin.syncNote(this.plugin.find(this.path),true);new Notice('Nota recuperada em um novo arquivo.');});
    }
    scroll.scrollTop=offset;
    if(moved){
      moved.scrollIntoView({block:'nearest',inline:'nearest'});
      if(focus)moved.focus({preventScroll:true});
    }
  }
  onClose(){this.closed=true;this.drag?.cancel();this.contentEl.empty();}
}
class Options extends PluginSettingTab {
  constructor(app,plugin){super(app,plugin);this.plugin=plugin;}
  display(){
    this.containerEl.empty();element(this.containerEl,'h2','','PDF Marcações');
    new Setting(this.containerEl).setName('Traduzir palavras ao selecionar').setDesc('Envia a palavra selecionada ao Google Tradutor e mostra a tradução em português. Para frases, use o botão Traduzir.').addToggle(t=>t.setValue(this.plugin.settings.translateWords).onChange(async value=>{
      this.plugin.settings.translateWords=value;
      for(const session of this.plugin.sessions.values())session.hidePalette();
      await this.plugin.saveData(this.plugin.settings);
    }));
    element(this.containerEl,'p','','Abra um PDF no leitor nativo. Selecione texto e clique com o botão direito para escolher uma das cinco cores. A nota é criada ao lado do livro, ao criar a primeira marcação ou seção.');
    new Setting(this.containerEl).setName('Marcar ao selecionar').setDesc('Com mouse ou teclado, salva a seleção com a cor escolhida. Por toque, ajuste as alças e confirme numa cor. Toque breve em uma marcação salva para editar.').addToggle(t=>t.setValue(this.plugin.settings.automatic).onChange(async v=>{this.plugin.settings.automatic=v;await this.plugin.saveData(this.plugin.settings);for(const s of this.plugin.sessions.values())s.updateButtons();}));
    element(this.containerEl,'p','','As cores aparecem neste leitor. As tags das marcações também ficam nos metadados do PDF. Os trechos ficam em Markdown e as posições ficam em Sistema/Marcações de PDF/Dados. PDFs de imagem precisam de OCR prévio para selecionar texto.');
  }
}
module.exports=PDFMarcacoes;
module.exports.PDFSession=PDFSession;
