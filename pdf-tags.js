"use strict";
const {parseTags}=require('./core');
const TAG_CATALOG='Sistema/Marcações de PDF/Tags dos PDFs.json';
const METADATA_FIELD='ObsidianPDFMarcacoesTags';
const CATALOG_BATCH=12;
const PARALLEL_PDFS=3;
const SMALL_PDF_BYTES=8*1024*1024;
const tagKey=tag=>tag.normalize('NFC').toLocaleLowerCase('pt-BR');
class PdfMetadataUnavailable extends Error {}
let pdfLib;
function engine(){return pdfLib??=require('./vendor/pdf-lib.min.js');}

const cleanTags=tags=>parseTags(tags.join(' ')).sort((a,b)=>tagKey(a).localeCompare(tagKey(b),'pt-BR'));
function editTagList(tags,edits){
  const removed=new Set(edits.filter(edit=>edit.from).map(edit=>tagKey(edit.from)));
  return cleanTags([...edits.map(edit=>edit.to).filter(Boolean),...tags.filter(tag=>!removed.has(tagKey(tag)))]);
}
function checkTagEdits(tags,edits){
  const keys=new Set(tags.map(tagKey));
  if(edits.some(edit=>edit.from && !keys.has(tagKey(edit.from))))
    throw Error('A tag já mudou. Abra o menu do PDF novamente.');
}
function documentTags(doc){
  return cleanTags((doc?.highlights||[]).flatMap(mark=>mark.tags||[]));
}
function readInfo(doc){
  const {PDFDict,PDFName}=engine();
  const info=doc.context.lookup(doc.context.trailerInfo.Info);
  if(info!==undefined&&!(info instanceof PDFDict))throw Error('Metadados do PDF em formato inválido.');
  const pdfField=info?.lookup(PDFName.of(METADATA_FIELD));
  if(!pdfField)return {tags:[],added:[],indexTags:[],highlightTags:[],omittedTags:[]};
  const value=JSON.parse(pdfField.decodeText());
  if(value.version!==1 || !Array.isArray(value.tags) || !Array.isArray(value.added))
    throw Error('Metadados de marcações em formato desconhecido.');
  const tags=parseTags(value.tags.join(' '));
  const keys=new Set(tags.map(tagKey));
  const added=value.added.filter(tag=>typeof tag==='string' && keys.has(tagKey(tag)));
  const indexTags=cleanTags(value.indexTags || []);
  const highlightTags=cleanTags(value.highlightTags || tags);
  const omittedTags=cleanTags(value.omittedTags || []);
  return {tags,added,indexTags,highlightTags,omittedTags};
}
async function readPdfTags(bytes){
  const {PDFDocument,ParseSpeeds}=engine();
  const doc=await PDFDocument.load(bytes,{updateMetadata:false,parseSpeed:ParseSpeeds.Fast});
  return readInfo(doc).tags;
}
function extendsPdf(original,updated){
  const before=ArrayBuffer.isView(original)
    ? new DataView(original.buffer,original.byteOffset,original.byteLength)
    : new DataView(original);
  if(updated.byteLength<=before.byteLength)return false;
  const after=new DataView(updated.buffer,updated.byteOffset,updated.byteLength);
  let offset=0;
  for(;offset+4<=before.byteLength;offset+=4){
    if(before.getUint32(offset)!==after.getUint32(offset))return false;
  }
  for(;offset<before.byteLength;offset++){
    if(before.getUint8(offset)!==after.getUint8(offset))return false;
  }
  return true;
}
async function preparePdfTagUpdate(bytes,change){
  const {PDFDocument,PDFName,PDFDict,PDFHexString,ParseSpeeds}=engine();
  let doc,previous;
  try{
    doc=await PDFDocument.load(bytes,{updateMetadata:false,forIncrementalUpdate:true,
      throwOnInvalidObject:true,parseSpeed:ParseSpeeds.Fast});
    previous=readInfo(doc);
  }catch(error){
    throw new PdfMetadataUnavailable('Não foi possível ler os metadados do PDF. '+error.message);
  }
  const update=Array.isArray(change)?{highlightTags:change}:change;
  const highlightTags=cleanTags(update.highlightTags ?? previous.highlightTags);
  let indexTags=cleanTags([...previous.indexTags,...update.indexTags || []]);
  const restored=new Set((update.restoreTags||[]).map(tagKey));
  let omittedTags=previous.omittedTags.filter(tag=>!restored.has(tagKey(tag)));
  if(update.fileEdits?.length){
    checkTagEdits(previous.tags,update.fileEdits);
    indexTags=editTagList(indexTags,update.fileEdits);
    const omissions=update.fileEdits.map(({from,to})=>({from:to,to:from}));
    const added=new Set(update.fileEdits.map(edit=>edit.to).filter(Boolean).map(tagKey));
    omittedTags=editTagList(omittedTags,omissions).filter(tag=>!added.has(tagKey(tag)));
  }
  const omitted=new Set(omittedTags.map(tagKey));
  const tags=cleanTags([...indexTags,...highlightTags]).filter(tag=>!omitted.has(tagKey(tag)));
  if(JSON.stringify([previous.tags,previous.indexTags,previous.highlightTags,previous.omittedTags])===
     JSON.stringify([tags,indexTags,highlightTags,omittedTags]))
    return {bytes:null,tags};
  const name=value=>PDFName.of(value);
  if(doc.isEncrypted || doc.context.trailerInfo.Encrypt)
    throw new PdfMetadataUnavailable('O PDF é protegido.');
  const signed=doc.catalog.has(name('Perms')) || doc.context.enumerateIndirectObjects().some(([,value])=>
    value instanceof PDFDict && value.has(name('ByteRange')));
  if(signed)throw new PdfMetadataUnavailable('O PDF tem assinatura digital.');
  const current=doc.getKeywords()??'';
  let keywords=current;
  const suffix=previous.added.map(tag=>'#'+tag).join('; ');
  if(suffix && keywords===suffix)keywords='';
  else if(suffix && keywords.endsWith('; '+suffix))keywords=keywords.slice(0,-suffix.length-2);
  const known=new Set(keywords.split(/[;,]/u).map(part=>tagKey(part.trim())));
  const added=tags.filter(tag=>!known.has('#'+tagKey(tag)));
  const next=[keywords,added.map(tag=>'#'+tag).join('; ')].filter(Boolean).join('; ');
  const info=doc.getInfoDict();
  if(next!==current){
    if(next) info.set(name('Keywords'),PDFHexString.fromText(next));
    else info.delete(name('Keywords'));
  }
  if(tags.length||omittedTags.length)
    info.set(name(METADATA_FIELD),PDFHexString.fromText(JSON.stringify({version:1,tags,added,indexTags,highlightTags,omittedTags})));
  else info.delete(name(METADATA_FIELD));
  const updated=await doc.save({useObjectStreams:false,updateFieldAppearances:false,addDefaultPage:false});
  if(!extendsPdf(bytes,updated))
    throw Error('A atualização incremental do PDF não pôde ser confirmada.');
  const verified=await readPdfTags(updated);
  if(JSON.stringify(verified)!==JSON.stringify(tags))throw Error('Não foi possível conferir as tags gravadas no PDF.');
  return {bytes:updated,tags};
}
async function writePdfTags(bytes,change){return (await preparePdfTagUpdate(bytes,change)).bytes;}

class PdfTagCatalog {
  constructor(vault){
    this.vault=vault;
    this.checked=new Map();
  }
  async snapshot(){
    const file=this.vault.getAbstractFileByPath(TAG_CATALOG);
    if(!file)return {pdfs:{},references:{}};
    const source=JSON.parse(await this.vault.read(file));
    if(source?.schema!==1 || !source.pdfs || typeof source.pdfs!=='object'||Array.isArray(source.pdfs)||
      (source.references!=null&&(typeof source.references!=='object'||Array.isArray(source.references))))
      throw Error('Catálogo de tags dos PDFs inválido.');
    return {pdfs:source.pdfs,references:source.references||{}};
  }
  async editorState(file){
    const path=file.path,stamp=this.stamp(file);
    const {pdfs,references}=await this.snapshot();
    const combined={...pdfs,...references};
    let external=Object.hasOwn(references,path);
    let tags=combined[path]??[];
    if(!external && this.checked.get(path)!==stamp){
      const bytes=await this.vault.readBinary(file);
      try{tags=await readPdfTags(bytes);}
      catch{external=true;}
    }
    if(file.path!==path||this.stamp(file)!==stamp)throw Error('O PDF mudou. Abra as tags novamente.');
    return {tags:cleanTags(tags),external,known:Object.values(combined).flat()};
  }
  async update(change){
    const file=this.vault.getAbstractFileByPath(TAG_CATALOG);
    if(!file){
      const pdfs=Object.create(null);
      const references=Object.create(null);
      change(pdfs,references);
      const entries=Object.keys(references).length?{references}:{};
      if(Object.keys(pdfs).length||entries.references){
        const folder=TAG_CATALOG.slice(0,TAG_CATALOG.lastIndexOf('/'));
        if(!this.vault.getAbstractFileByPath(folder))await this.vault.createFolder(folder);
        await this.vault.create(TAG_CATALOG,JSON.stringify({schema:1,pdfs,...entries},null,2));
      }
      return;
    }
    const previous=await this.vault.read(file);
    const transform=text=>{
      const value=JSON.parse(text);
      if(value.schema!==1 || !value.pdfs || Array.isArray(value.pdfs))throw Error('Catálogo de tags dos PDFs inválido.');
      const snapshot=JSON.stringify(value);
      const references=value.references || Object.create(null);
      change(value.pdfs,references);
      if(value.references||Object.keys(references).length)value.references=references;
      return JSON.stringify(value)===snapshot?text:JSON.stringify(value,null,2);
    };
    if(transform(previous)!==previous)await this.vault.process(file,transform);
  }
  async edit(file,edits){
    const [result]=await this.editBatch([{path:file.path,file,edits}]);
    if(result.error)throw Error(result.error);
    return result.storage;
  }
  async prepareEdit({path,file,edits},references){
    if(!file||file.path!==path)throw Error('O PDF não está mais disponível.');
    if(Object.hasOwn(references,path))return {path,storage:'catalog',edits};
    try{
      const {tags,stamp}=await this.writeBinary(file,{fileEdits:edits});
      return {path,storage:'pdf',tags,stamp,file};
    }catch(error){
      if(!(error instanceof PdfMetadataUnavailable))throw error;
      return {path,storage:'catalog',edits};
    }
  }
  async editBatch(entries,onProgress=()=>{}){
    if(!entries.length)return [];
    const {references}=await this.snapshot();
    const results=[];
    for(let offset=0;offset<entries.length;offset+=CATALOG_BATCH){
      const chunk=entries.slice(offset,offset+CATALOG_BATCH);
      const pending=[];
      // Work on a few small PDFs at a time. Large PDFs can need several times their on-disk size in memory.
      for(let index=0;index<chunk.length;){
        const start=index++;
        if(chunk[start].file?.stat?.size<=SMALL_PDF_BYTES){
          while(index<chunk.length && index-start<PARALLEL_PDFS && chunk[index].file?.stat?.size<=SMALL_PDF_BYTES)index++;
        }
        const next=await Promise.all(chunk.slice(start,index).map(async entry=>{
          try{return await this.prepareEdit(entry,references);}
          catch(error){return {path:entry.path,error:error.message};}
        }));
        pending.push(...next);
        if(index<chunk.length)onProgress(results.length+pending.length);
      }
      let committed=pending;
      try{
        if(pending.some(result=>!result.error))await this.update((pdfs,refs)=>{
          committed=pending.map(result=>{
            const {path,storage,tags,edits}=result;
            if(result.error)return result;
            if(storage==='pdf'){
              this.setEmbedded(pdfs,path,tags);
            }else{
              const current=refs[path] ?? pdfs[path] ?? [];
              try{checkTagEdits(current,edits);}
              catch(error){return {path,error:error.message};}
              refs[path]=editTagList(current,edits);
            }
            return {path,storage};
          });
        });
      }catch(error){
        const failed=pending.map(result=>result.error?result:
          {path:result.path,error:'Falha ao salvar o catálogo: '+error.message});
        results.push(...failed,...entries.slice(offset+chunk.length).map(({path})=>
          ({path,error:'Operação interrompida após erro no catálogo.'})));
        return results;
      }
      for(const result of pending){
        if(result.file?.path===result.path && this.stamp(result.file)===result.stamp)
          this.checked.set(result.path,result.stamp);
      }
      results.push(...committed);
      onProgress(results.length);
    }
    return results;
  }
  setEmbedded(pdfs,path,tags){
    if(tags.length)pdfs[path]=tags;
    else delete pdfs[path];
  }
  stamp(file){return file.stat.mtime+':'+file.stat.size;}
  async read(file,force=false){
    const path=file.path,stamp=this.stamp(file);
    if(!force&&this.checked.get(path)===stamp)return;
    const tags=await readPdfTags(await this.vault.readBinary(file));
    if(path!==file.path||stamp!==this.stamp(file))return;
    await this.update(pdfs=>this.setEmbedded(pdfs,path,tags));
    this.checked.set(path,stamp);
  }
  async write(file,tags){
    const path=file.path;
    const {tags:next,stamp}=await this.writeBinary(file,tags);
    await this.update(pdfs=>this.setEmbedded(pdfs,path,next));
    if(file.path===path && this.stamp(file)===stamp)this.checked.set(path,stamp);
  }
  async writeBinary(file,tags){
    const path=file.path;
    const stat=await this.vault.adapter.stat(path);
    if(!stat)throw Error('O PDF não está mais disponível.');
    const before=await this.vault.readBinary(file);
    const result=await preparePdfTagUpdate(before,tags);
    const after=result.bytes;
    const current=await this.vault.adapter.stat(path);
    if(!current||path!==file.path||current.mtime!==stat.mtime||current.size!==stat.size)
      throw Error('O PDF mudou durante a edição. Tente atualizar as tags novamente.');
    if(after){
      const buffer=after.byteOffset===0 && after.byteLength===after.buffer.byteLength?after.buffer:
        after.buffer.slice(after.byteOffset,after.byteOffset+after.byteLength);
      await this.vault.modifyBinary(file,buffer);
    }
    return {tags:result.tags,stamp:this.stamp(file)};
  }
  async move(old,path){
    for(const entry of this.checked.keys())if(entry===old||entry.startsWith(old+'/'))this.checked.delete(entry);
    await this.update((pdfs,references)=>{
      for(const files of [pdfs,references].filter(Boolean)){
        for(const key of Object.keys(files)){
          if(key!==old&&!key.startsWith(old+'/'))continue;
          if(path)files[path+key.slice(old.length)]=files[key];
          delete files[key];
        }
      }
    });
  }
}

module.exports={PdfTagCatalog,documentTags,readPdfTags,writePdfTags,preparePdfTagUpdate};
