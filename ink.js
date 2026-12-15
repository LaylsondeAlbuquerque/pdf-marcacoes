"use strict";
const {rotatePoint}=require('./core');
const INK_FOLDER='Sistema/Marcações de PDF/Escrita';
const GRID=10000;
const id=()=>crypto.randomUUID().replace(/-/g,'');
const clamp=value=>Math.max(0,Math.min(1,value));
const colors=[
  ['Azul','#2457dc'],['Preto','#17191f'],['Vermelho','#dc344a'],
  ['Verde','#079565'],['Roxo','#9144db'],['Amarelo','#ffcc21'],['Branco','#ffffff']
];

function applyEdit(strokes,edit){
  if(!edit.remove.length&&edit.add.length===1){
    const s=edit.add[0];
    if((!strokes.length||strokes[strokes.length-1].time<=s.time)&&!strokes.some(v=>v.id===s.id))
      return strokes.concat(s);
  }
  const removed=new Set(edit.remove.map(stroke=>stroke.id));
  const next=strokes.filter(stroke=>!removed.has(stroke.id));
  const known=new Set(next.map(stroke=>stroke.id));
  for(const stroke of edit.add)if(!known.has(stroke.id))next.push(stroke);
  return next.sort((a,b)=>a.time-b.time);
}

function parsePage(text){
  const data=JSON.parse(text);
  if(data.schema!==1 || typeof data.pdfPath!=='string' || !Number.isInteger(data.page) ||
     !Array.isArray(data.strokes) || !data.strokes.every(stroke=>
       typeof stroke.id==='string' && /^#[0-9a-f]{6}$/i.test(stroke.color) &&
       Number.isFinite(stroke.width) && stroke.width>0 && Number.isFinite(stroke.aspect) && stroke.aspect>0 &&
       Array.isArray(stroke.points) && stroke.points.length>=3 && stroke.points.length%3===0 &&
       stroke.points.every(Number.isFinite)))throw Error('Arquivo de escrita inválido.');
  return data;
}

class InkStore {
  constructor(plugin){
    this.plugin=plugin;
    this.vault=plugin.app.vault;
    this.pages=new Map();
  }
  isPage(file){return file.path.startsWith(INK_FOLDER+'/') && file.extension==='json';}
  async load(){
    for(const file of this.vault.getFiles().filter(file=>this.isPage(file))){
      try{await this.read(file);}
      catch(error){this.plugin.fire(()=>{throw Error('Falha ao ler '+file.path+': '+error.message);});}
    }
  }
  async read(file){
    const data=parsePage(await this.vault.read(file));
    this.pages.set(file.path,data);
  }
  records(pdfPath,page){
    const matches=[];
    for(const [path,data] of this.pages){
      if(data.pdfPath===pdfPath && data.page===page)matches.push([path,data]);
    }
    return matches;
  }
  strokes(pdfPath,page){
    return this.records(pdfPath,page).flatMap(([,data])=>data.strokes);
  }
  async update(path,transform){
    const file=this.vault.getAbstractFileByPath(path);
    if(!file)throw Error('A página de escrita foi movida ou excluída.');
    this.plugin.writing.add(path);
    try{
      let latest,encoded;
      await this.vault.process(file,text=>{
        // Reuse only an exact match. Sync may change the file between strokes.
        const cache=this.lastWrite;
        latest=transform(cache?.path===path&&cache.text===text?cache.data:parsePage(text));
        encoded=JSON.stringify(latest);
        return encoded;
      });
      this.lastWrite=encoded.length<=2500000?{path,text:encoded,data:latest}:null;
      this.pages.set(path,latest);
    }finally{this.plugin.writing.delete(path);}
  }
  async save(pdfPath,edit){
    const records=this.records(pdfPath,edit.page);
    if(!records.length){
      if(!edit.add.length)return;
      await this.plugin.folders(INK_FOLDER);
      const path=INK_FOLDER+'/'+id()+'.json';
      const data={schema:1,pdfPath,page:edit.page,strokes:edit.add};
      this.plugin.writing.add(path);
      try{
        await this.vault.create(path,JSON.stringify(data));
        this.pages.set(path,data);
      }finally{this.plugin.writing.delete(path);}
      return;
    }
    // Sync can deliver two independently created records for the same page.
    for(const [path,record] of records){
      const additions=path===records[0][0]?edit.add:[];
      if(!additions.length&&!record.strokes.some(s=>edit.remove.some(r=>r.id===s.id)))continue;
      await this.update(path,current=>{
        if(current.pdfPath!==pdfPath||current.page!==edit.page)throw Error('A página mudou. Abra o PDF novamente.');
        return {...current,strokes:applyEdit(current.strokes,{add:additions,remove:edit.remove})};
      });
    }
  }
  async rename(oldPath,newPath){
    for(const [path,record] of [...this.pages]){
      if(record.pdfPath===oldPath||record.pdfPath.startsWith(oldPath+'/')){
        await this.update(path,current=>current.pdfPath===record.pdfPath
          ?{...current,pdfPath:newPath+record.pdfPath.slice(oldPath.length)}:current);
      }
    }
  }
}

function svgElement(parent,tag,attrs){
  const node=parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  parent.appendChild(node);
  return node;
}

// Coordinates use a fixed grid on the unrotated page. Width is relative to its short edge.
function geometry(stroke,rotation){
  const ratio=rotation%180===0?stroke.aspect:1/stroke.aspect;
  return {width:GRID/Math.min(1,ratio),height:GRID*Math.max(1,ratio)};
}

function drawStroke(layer,stroke,rotation){
  const {width,height}=geometry(stroke,rotation);
  const svg=svgElement(layer,'svg',{viewBox:'0 0 '+width+' '+height,preserveAspectRatio:'none',
    fill:'none',stroke:stroke.color,'stroke-linecap':'round','stroke-linejoin':'round',
    opacity:stroke.marker?0.38:1,'data-stroke':stroke.id});
  const points=stroke.points;
  let path='',penWidth,previous,x,y;
  const flush=()=>{
    if(path)svgElement(svg,'path',{d:path,'stroke-width':penWidth});
  };
  for(let i=0;i<points.length;i+=3){
    const [u,v]=rotatePoint(points[i]/GRID,points[i+1]/GRID,rotation);
    const next={x:Math.round(u*width),y:Math.round(v*height)};
    const pressure=stroke.marker?1:points[i+2]/10;
    const thickness=stroke.width*pressure;
    if(!previous){
      previous=next;
      x=next.x;y=next.y;
    }
    if(thickness!==penWidth){
      flush();
      path='M'+x+' '+y;
      penWidth=thickness;
    }
    x=(next.x+previous.x)/2;
    y=(next.y+previous.y)/2;
    path+=' Q'+previous.x+' '+previous.y+' '+x+' '+y;
    previous=next;
  }
  path+=' L'+previous.x+' '+previous.y;
  flush();
  return svg;
}

// One reusable preview, independent of the PDF renderer and its page canvases.
// The samples in the saved stroke always retain their original precision.
class InkPreview {
  constructor(doc){
    this.host=doc.createElement('div');
    this.host.className='pdfm-ink-live';
    this.host.setAttribute('aria-hidden','true');
    const canvas=this.canvas=doc.createElement('canvas');
    canvas.style.cssText='width:100%;height:100%;display:block;pointer-events:none';
    this.host.attachShadow({mode:'open'}).appendChild(canvas);
    const ctx=this.ctx=canvas.getContext('2d',{desynchronized:true})||canvas.getContext('2d');
    if(!ctx)throw Error('Canvas indisponível');
  }
  begin(g){
    const {bounds,stroke,node}=g;
    const {canvas,ctx,host}=this;
    const scale=Math.min(1.5,2048/Math.max(bounds.width,bounds.height),
      Math.sqrt(1500000/(bounds.width*bounds.height)));
    const w=Math.max(1,Math.round(bounds.width*scale));
    const h=Math.max(1,Math.round(bounds.height*scale));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    ctx.setTransform(w,0,0,h,0,0);
    ctx.strokeStyle=ctx.fillStyle=stroke.color;
    ctx.lineCap=ctx.lineJoin='round';
    const size=geometry(stroke,g.rotation);
    ctx.scale(1/size.width,1/size.height);
    this.size=size;
    this.pad=Math.ceil(stroke.width+3*Math.max(size.width/w,size.height/h));
    this.count=0;
    host.style.opacity=stroke.marker?'0.38':'1';
    if(host.parentNode!==node)node.appendChild(host);
  }
  draw(g){
    const {ctx,size}=this;
    const {points:p,width,marker}=g.stroke;
    if(this.count===p.length)return;
    let pressure;
    for(let i=this.count;i<p.length;i+=3){
      const [u,v]=rotatePoint(p[i]/GRID,p[i+1]/GRID,g.rotation);
      const x=u*size.width,y=v*size.height,weight=marker?10:p[i+2];
      if(i===0){
        this.left=this.right=x;this.top=this.bottom=y;
        ctx.beginPath();
        ctx.arc(x,y,width*weight/20,0,Math.PI*2);
        ctx.fill();
      }else{
        if(weight!==pressure){
          if(pressure!==undefined)ctx.stroke();
          pressure=weight;
          ctx.beginPath();
          ctx.lineWidth=width*weight/10;
          ctx.moveTo(this.x,this.y);
        }
        ctx.lineTo(x,y);
        this.left=Math.min(this.left,x);this.top=Math.min(this.top,y);
        this.right=Math.max(this.right,x);this.bottom=Math.max(this.bottom,y);
      }
      this.x=x;this.y=y;
    }
    if(pressure!==undefined)ctx.stroke();
    this.count=p.length;
  }
  clear(){
    if(this.count)this.ctx.clearRect(this.left-this.pad,this.top-this.pad,
      this.right-this.left+2*this.pad,this.bottom-this.top+2*this.pad);
    this.count=0;
  }
  dispose(){
    this.host.remove();
    this.canvas.width=this.canvas.height=0;
  }
}

// Use short SVG segments instead of a composited canvas on e-paper.
class PaperPreview {
  constructor(doc){
    this.host=doc.createElement('div');
    this.host.className='pdfm-ink-live';
    this.host.setAttribute('aria-hidden','true');
  }
  begin(g){
    const {stroke,node,rotation,bounds}=g;
    this.size=geometry(stroke,rotation);
    const minWidth=2*GRID/Math.min(bounds.width,bounds.height);
    this.svg=svgElement(this.host,'svg',{viewBox:'0 0 '+this.size.width+' '+this.size.height,
      width:'100%',height:'100%',preserveAspectRatio:'none',fill:'none',stroke:stroke.color,
      'stroke-width':Math.max(minWidth,stroke.width),'stroke-linejoin':'round','stroke-linecap':'round',
      opacity:stroke.marker?0.38:1});
    this.count=0;
    if(this.host.parentNode!==node)node.appendChild(this.host);
  }
  draw(g){
    const p=g.stroke.points;
    if(this.count===p.length)return;
    for(let i=this.count;i<p.length;i+=3){
      const [u,v]=rotatePoint(p[i]/GRID,p[i+1]/GRID,g.rotation);
      const point=Math.round(u*this.size.width)+' '+Math.round(v*this.size.height);
      if(i%96===0){
        if(i)this.segment.setAttribute('d',this.path);
        this.segment=svgElement(this.svg,'path',{});
        this.path='M'+(i?this.last:point);
      }
      this.path+=' L'+point;
      this.last=point;
    }
    this.segment.setAttribute('d',this.path);
    this.count=p.length;
  }
  clear(){this.host.replaceChildren();this.segment=this.svg=null;}
  dispose(){this.host.remove();}
}

const inkBounds=new WeakMap();
function strokeBounds(stroke,rotation){
  let box=inkBounds.get(stroke);
  if(box?.rotation===rotation)return box;
  box={rotation,left:1,top:1,bottom:0,right:0};
  const p=stroke.points;
  for(let i=0;i<p.length;i+=3){
    const [x,y]=rotatePoint(p[i]/GRID,p[i+1]/GRID,rotation);
    box.left=Math.min(box.left,x);box.top=Math.min(box.top,y);
    box.right=Math.max(box.right,x);box.bottom=Math.max(box.bottom,y);
  }
  inkBounds.set(stroke,box);
  return box;
}
function hitStroke(stroke,x,y,bounds,rotation){
  const points=stroke.points;
  const radius=8+stroke.width*Math.min(bounds.width,bounds.height)/(2*GRID);
  const box=strokeBounds(stroke,rotation);
  if(x<box.left*bounds.width-radius||x>box.right*bounds.width+radius||
     y<box.top*bounds.height-radius||y>box.bottom*bounds.height+radius)return false;
  let ax,ay;
  for(let i=0;i<points.length;i+=3){
    const [u,v]=rotatePoint(points[i]/GRID,points[i+1]/GRID,rotation);
    const bx=u*bounds.width,by=v*bounds.height;
    if(i===0){ax=bx;ay=by;}
    const dx=bx-ax,dy=by-ay;
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1));
    if((x-ax-t*dx)**2+(y-ay-t*dy)**2<=radius*radius)return true;
    ax=bx;ay=by;
  }
  return false;
}

// Self-contained in each plugin: only the preview sees raw or estimated points.
// Persistent ink continues to use the normal pointermove/coalesced sample stream.
const tipLevels = ["Desligada","Moderada","Maior"];
class PenTip {
  constructor(target,parent,down,bounds,color,width,level) {
    this.target=target;
    this.parent=parent;
    this.bounds=bounds;
    this.level=level;
    this.color=color;
    this.width=width;
    this.rawCount=this.predictions=0;
    this.x=this.anchorX=down.clientX-bounds.left;
    this.y=this.anchorY=down.clientY-bounds.top;
    this.time=down.timeStamp;
    this.vx=this.vy=this.dx=this.dy=0;
    const id=down.pointerId;
    this.raw=e=>{
      if(e.pointerId!==id || !this.parent.isConnected)return;
      this.rawCount++;
      this.observe(e);
      this.draw();
    };
    target.addEventListener("pointerrawupdate",this.raw,{capture:true,passive:true});
  }
  observe(e) {
    const x=e.clientX-this.bounds.left,y=e.clientY-this.bounds.top;
    const dt=e.timeStamp-this.time;
    if(dt<0)return;
    const dx=x-this.x,dy=y-this.y;
    if(dt===0) {
      if(dx||dy){this.x=x;this.y=y;this.dx=this.dy=this.vx=this.vy=0;}
      return;
    }
    if(!dx&&!dy&&dt<3)return;
    this.x=x;this.y=y;this.time=e.timeStamp;
    const vx=dx/Math.max(2,dt),vy=dy/Math.max(2,dt);
    const speed=Math.hypot(vx,vy),last=Math.hypot(this.vx,this.vy);
    const alignment=(vx*this.vx+vy*this.vy)/(last*speed||1);
    this.dx=this.dy=0;
    if(dt<55 && speed>0.05 && last>0.05 && alignment>0.86 && speed<3.5) {
      // Shorten the estimate on curves and when slowing down.
      const limit=this.level===2?18:10;
      const ms=this.level===2?32:18;
      const gain=Math.min(ms,limit/speed)*Math.min(1,speed/last,last*1.6/speed)
        *Math.min(1,(alignment-0.86)/0.12);
      this.dx=vx*gain;this.dy=vy*gain;
    }
    this.vx=dt<55?vx:0;this.vy=dt<55?vy:0;
  }
  move(e,samples) {
    for(const sample of samples)this.observe(sample);
    this.observe(e);
    this.anchorX=e.clientX-this.bounds.left;
    this.anchorY=e.clientY-this.bounds.top;
    this.draw();
  }
  draw() {
    const {width,height}=this.bounds;
    const x=Math.max(0,Math.min(width,this.x+this.dx));
    const y=Math.max(0,Math.min(height,this.y+this.dy));
    if(Math.abs(x-this.anchorX)+Math.abs(y-this.anchorY)<0.6) {
      this.clear();
      return;
    }
    if(!this.layer) {
      const create=name=>this.parent.ownerDocument.createElementNS("http://www.w3.org/2000/svg",name);
      const layer=this.layer=create("svg");
      layer.setAttribute("class","pen-tip-preview");
      layer.setAttribute("aria-hidden","true");
      layer.setAttribute("viewBox","0 0 "+width+" "+height);
      layer.setAttribute("preserveAspectRatio","none");
      layer.style.cssText="position:absolute;inset:0;z-index:5;width:100%;height:100%;max-width:none;max-height:none;pointer-events:none;overflow:hidden";
      const line=this.line=create("path");
      line.setAttribute("fill","none");
      line.setAttribute("stroke",this.color);
      line.setAttribute("stroke-width",String(this.width));
      line.setAttribute("stroke-linecap","round");
      line.setAttribute("stroke-linejoin","round");
      layer.appendChild(line);
      this.parent.appendChild(layer);
    }
    const d="M"+this.anchorX+" "+this.anchorY+" L"+this.x+" "+this.y+" "+x+" "+y;
    if(this.path===d)return;
    this.path=d;
    this.line.setAttribute("d",d);
    if(this.dx||this.dy)this.predictions++;
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.clear(),60);
  }
  clear() {
    clearTimeout(this.timer);
    if(this.path)this.line.removeAttribute("d");
    this.path=null;
  }
  destroy() {
    this.target.removeEventListener("pointerrawupdate",this.raw,true);
    clearTimeout(this.timer);
    this.layer?.remove();
  }
}

class InkController {
  constructor(session,ui,signal){
    this.session=session;
    this.plugin=session.plugin;
    this.root=session.root;
    this.doc=session.doc;
    const preference=this.plugin.app?.loadLocalStorage?.('pdfm-light-ink');
    this.light=typeof preference==='boolean'?preference:
      !!ui.android||/Android/i.test(this.doc.defaultView.navigator.userAgent);
    this.eink=this.plugin.app?.loadLocalStorage?.('pdfm-eink')===true;
    const lead=this.plugin.app?.loadLocalStorage?.('pdfm-pen-lead');
    this.tipLevel=[0,1,2].includes(lead)?lead:1;
    this.enabled=false;
    this.tool='pen';
    this.pens={pen:{width:28,color:colors[0][1]},marker:{width:190,color:colors[5][1]}};
    this.undoStack=[];
    this.redoStack=[];
    this.pending=[];
    this.toolbar(ui);
    const listen=(target,event,callback)=>target.addEventListener(event,callback,{capture:true,signal});
    listen(this.root,'pointerdown',event=>this.start(event));
    listen(this.root,'pointermove',event=>this.move(event));
    listen(this.root,'pointerup',event=>this.end(event));
    listen(this.root,'pointercancel',event=>this.end(event,true));
    listen(this.root,'lostpointercapture',event=>this.end(event,true));
    listen(this.root,'contextmenu',event=>{
      if(this.enabled&&event.target.closest?.('.pdfViewer .page')){event.preventDefault();event.stopImmediatePropagation();}
    });
    listen(this.doc,'pointerdown',event=>{
      if(!this.popover.hidden&&!this.popover.contains(event.target)&&!this.settingsButton.contains(event.target))
        this.showSettings(false);
    });
    listen(this.root,'keydown',event=>{
      if(!this.enabled)return;
      if(event.key==='Escape'){
        if(this.popover.hidden)this.toggle(false);
        else this.showSettings(false);
      }else if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){
        this.history(event.shiftKey||event.key.toLowerCase()==='y');
      }else return;
      event.preventDefault();
      event.stopPropagation();
    });
  }
  toolbar({element,iconButton,swatch}){
    const bar=this.session.bar;
    this.toggleButton=iconButton(bar,'pen-tool','Escrever à mão','pdfm-write');
    this.toggleButton.onclick=()=>this.toggle(true);
    this.strip=element(bar,'div','pdfm-ink-strip');
    this.strip.hidden=true;
    const action=(icon,label,handler)=>{
      const button=iconButton(this.strip,icon,label);
      button.onclick=handler;
      return button;
    };
    this.tools=new Map();
    for(const [tool,icon,label] of [['pen','pen','Caneta'],['marker','highlighter','Marca-texto à mão livre'],['erase','eraser','Borracha de traços']]){
      this.tools.set(tool,action(icon,label,()=>{
        if(this.tool===tool&&tool!=='erase'){this.showSettings(this.popover.hidden);return;}
        this.tool=tool;
        this.showSettings(false);
        this.update();
      }));
    }
    this.settingsButton=action('palette','Cor e espessura',()=>this.showSettings(this.popover.hidden));
    this.fingerButton=action('fingerprint','Escrever com o dedo',()=>{
      this.finger=!this.finger;
      this.update();
    });
    this.undo=action('undo-2','Desfazer traço',()=>this.history(false));
    this.redo=action('redo-2','Refazer traço',()=>this.history(true));
    this.done=action('check','Concluir escrita',()=>this.toggle(false));
    this.popover=element(this.doc.body,'div','pdfm-palette pdfm-ink-options');
    this.popover.hidden=true;
    this.popover.remove();
    const row=element(this.popover,'div','pdfm-tools');
    this.swatches=colors.map(([label,hex])=>{
      const button=swatch(row,{label,hex},'Tinta');
      button.onclick=()=>this.configure({color:hex});
      return {button,hex};
    });
    this.custom=element(row,'input','pdfm-ink-color');
    this.custom.type='color';
    this.custom.setAttribute('aria-label','Cor personalizada');
    this.custom.oninput=()=>this.configure({color:this.custom.value});
    const thickness=element(this.popover,'label','pdfm-ink-thickness','Espessura');
    this.slider=element(thickness,'input');
    this.slider.type='range';
    this.slider.oninput=()=>this.configure({width:Number(this.slider.value)});
    this.sample=element(thickness,'span','pdfm-ink-sample');
    const mode=element(this.popover,'label','pdfm-ink-mode');
    this.lightOption=element(mode,'input');
    this.lightOption.type='checkbox';
    this.lightOption.checked=this.light;
    element(mode,'span',null,'Modo leve neste dispositivo');
    const einkMode=element(this.popover,'label','pdfm-ink-mode');
    this.einkOption=element(einkMode,'input');
    this.einkOption.type='checkbox';
    this.einkOption.checked=this.eink;
    element(einkMode,'span',null,'Prévia para tela E Ink');
    const tipRow=element(this.popover,'label','pdfm-ink-mode','Antecipação da caneta');
    this.tipSelect=element(tipRow,'select');
    tipLevels.forEach((label,index)=>{element(this.tipSelect,'option',null,label).value=String(index);});
    this.tipSelect.value=String(this.tipLevel);
    this.tipSelect.disabled=!this.light;
    this.tipSelect.onchange=()=>{
      const value=this.tipSelect.value;
      this.plugin.app?.saveLocalStorage?.('pdfm-pen-lead',Number(value));
      for(const {ink} of this.plugin.sessions.values())if(ink){
        ink.tipLevel=Number(value);
        ink.tipSelect.value=value;
      }
    };
    this.lightOption.onchange=this.einkOption.onchange=event=>{
      if(event.target===this.lightOption&&!event.target.checked)this.einkOption.checked=false;
      const eink=this.einkOption.checked,light=eink||this.lightOption.checked;
      this.plugin.app?.saveLocalStorage?.('pdfm-light-ink',light);
      this.plugin.app?.saveLocalStorage?.('pdfm-eink',eink);
      for(const session of this.plugin.sessions.values())session.ink?.setLight(light,eink);
    };
    this.update();
  }
  setLight(light,eink){
    this.light=this.lightOption.checked=light;
    this.tipSelect.disabled=!light;
    this.eink=this.einkOption.checked=eink;
    if(!this.gesture)this.releasePreview();
  }
  releasePreview(){
    this.preview?.dispose();
    this.preview=null;
  }
  configure(settings){
    Object.assign(this.pens[this.tool],settings);
    this.update();
  }
  update(){
    for(const [name,button] of this.tools)button.setAttribute('aria-pressed',String(name===this.tool));
    this.fingerButton.setAttribute('aria-pressed',String(!!this.finger));
    this.undo.disabled=!this.undoStack.length;
    this.redo.disabled=!this.redoStack.length;
    const pen=this.pens[this.tool];
    this.settingsButton.disabled=!pen;
    if(!pen)return;
    this.settingsButton.style.setProperty('--pdfm-ink-color',pen.color);
    this.settingsButton.classList.add('pdfm-ink-palette');
    this.custom.value=pen.color;
    for(const {button,hex} of this.swatches)button.setAttribute('aria-pressed',String(pen.color===hex));
    this.slider.min=this.tool==='marker'?'65':'9';
    this.slider.max=this.tool==='marker'?'360':'105';
    this.slider.value=String(pen.width);
    this.sample.style.backgroundColor=pen.color;
    this.sample.style.height=Math.max(1,pen.width*0.065)+'px';
  }
  showSettings(open){
    this.popover.hidden=!open;
    this.settingsButton.setAttribute('aria-expanded',String(open));
    if(!open){this.popover.remove();return;}
    this.doc.body.appendChild(this.popover);
    const rect=this.settingsButton.getBoundingClientRect();
    const win=this.doc.defaultView;
    this.popover.style.left=Math.max(5,Math.min(rect.left-80,win.innerWidth-this.popover.offsetWidth-5))+'px';
    this.popover.style.top=(rect.bottom+this.popover.offsetHeight+6<win.innerHeight
      ?rect.bottom+5:Math.max(5,rect.top-this.popover.offsetHeight-5))+'px';
  }
  toggle(enabled){
    if(this.gesture)this.finish();
    if(!enabled)this.releasePreview();
    this.pan=null;
    this.enabled=enabled;
    this.showSettings(false);
    this.session.hidePalette();
    this.session.pending=null;
    this.session.tapStart=this.session.nativeTap=null;
    this.session.touchSelecting=false;
    clearTimeout(this.session.captureTimer);
    this.doc.getSelection()?.removeAllRanges();
    this.root.classList.toggle('pdfm-writing',enabled);
    this.session.bar.classList.toggle('pdfm-writing-bar',enabled);
    this.strip.hidden=!enabled;
    this.update();
    if(enabled)this.tools.get(this.tool).focus({preventScroll:true});
    else this.toggleButton.focus({preventScroll:true});
  }
  strokes(page){
    let strokes=this.plugin.inkStore.strokes(this.session.path,page);
    for(const edit of this.pending)if(edit.page===page)strokes=applyEdit(strokes,edit);
    return strokes;
  }
  paint(page,number,rotation){
    const g=this.gesture;
    if(g?.node===page&&(g.page!==number||g.rotation!==rotation))this.finish();
    let layer=page.querySelector(':scope > .pdfm-ink');
    const strokes=this.strokes(number);
    const active=this.gesture?.page===number?this.gesture:null;
    if(!strokes.length&&(!active||active.live)){layer?.remove();return;}
    if(!layer){
      layer=this.doc.createElement('div');
      layer.className='pdfm-ink';
      layer.setAttribute('aria-hidden','true');
      page.appendChild(layer);
    }
    if(layer.rotation!==rotation||layer.number!==number){
      layer.replaceChildren();
      layer.rotation=rotation;
      layer.number=number;
    }
    const nodes=new Map([...layer.children].map(node=>[node.dataset.stroke,node]));
    for(const stroke of strokes){
      const existing=nodes.get(stroke.id);
      if(active?.erased.has(stroke.id))continue;
      if(!existing||existing.pointCount!=null){
        existing?.remove();
        drawStroke(layer,stroke,rotation);
      }
      nodes.delete(stroke.id);
    }
    if(active?.stroke&&!active.live){
      const {stroke}=active;
      const previous=nodes.get(stroke.id);
      if(!previous||previous.pointCount!==stroke.points.length){
        previous?.remove();
        const preview=drawStroke(layer,stroke,rotation);
        preview.pointCount=stroke.points.length;
      }
      nodes.delete(stroke.id);
    }
    for(const node of nodes.values())node.remove();
  }
  start(event){
    if(!this.enabled)return;
    const page=event.target.closest?.('.pdfViewer .page[data-page-number]');
    if(!page)return;
    if(event.pointerType==='touch'){
      if(this.gesture?.type==='pen'||Date.now()<this.ignorePalmUntil)return;
      if(event.isPrimary===false){
        this.pan=null;
        if(this.gesture?.type==='touch')this.finish(true);
        return;
      }
      if(!this.finger){
        let host=page.parentElement;
        while(host!==this.root){
          const style=this.doc.defaultView.getComputedStyle(host);
          if((/auto|scroll/.test(style.overflowY)&&host.scrollHeight>host.clientHeight)||
             (/auto|scroll/.test(style.overflowX)&&host.scrollWidth>host.clientWidth))break;
          host=host.parentElement;
        }
        this.pan={host,id:event.pointerId,x:event.clientX,y:event.clientY};
        this.capture(event);
        return;
      }
    }
    if(event.pointerType==='pen'){
      this.pan=null;
      if(this.gesture?.type==='touch')this.finish(true);
    }
    const eraser=event.pointerType==='pen'&&(event.button===5||event.button===2||(event.buttons&32));
    if(this.gesture||(!eraser&&event.button!==0))return;
    const bounds=(page.querySelector(':scope > .pdfm-layer')||page).getBoundingClientRect();
    if(!bounds.width||!bounds.height)return;
    const rotation=this.session.rotation(page);
    const number=Number(page.dataset.pageNumber);
    const aspect=rotation%180===0?bounds.height/bounds.width:bounds.width/bounds.height;
    const stroke=eraser||this.tool==='erase'?null:{
      ...this.pens[this.tool],id:id(),marker:this.tool==='marker',aspect,time:Date.now(),points:[]
    };
    this.gesture={id:event.pointerId,page:number,node:page,type:event.pointerType,bounds,rotation,
      stroke,erased:new Map(),candidates:stroke?[]:this.strokes(number)};
    if(stroke&&this.light){
      try{
        const Renderer=this.eink?PaperPreview:InkPreview;
        if(this.preview && !(this.preview instanceof Renderer))this.releasePreview();
        this.preview??=new Renderer(this.doc);
        this.preview.begin(this.gesture);
        this.gesture.live=this.preview;
      }catch{this.releasePreview();}
    }
    this.capture(event);
    this.sampleEvent(event);
    this.renderSoon();
    if(this.tipLevel&&this.gesture.live&&!stroke.marker&&['pen','touch'].includes(event.pointerType)){
      const width=stroke.width*Math.min(bounds.width,bounds.height)/GRID;
      this.gesture.tip=new PenTip(this.root,page,event,bounds,stroke.color,
        Math.max(this.eink?2:1,width),this.tipLevel);
    }
  }
  capture(event){
    event.preventDefault();
    event.stopPropagation();
    try{this.root.setPointerCapture(event.pointerId);}
    catch(error){if(error.name!=='NotFoundError')throw error;}
  }
  sampleEvent(event){
    const gesture=this.gesture;
    const {bounds,rotation,stroke}=gesture;
    const x=event.clientX-bounds.left,y=event.clientY-bounds.top;
    if(!stroke){
      const prev=gesture.last||{x,y};
      const steps=Math.max(1,Math.ceil(Math.hypot(x-prev.x,y-prev.y)/6));
      for(const candidate of gesture.candidates){
        if(gesture.erased.has(candidate.id))continue;
        for(let i=1;i<=steps;i++){
          if(hitStroke(candidate,prev.x+(x-prev.x)*i/steps,prev.y+(y-prev.y)*i/steps,bounds,rotation)){
            gesture.erased.set(candidate.id,candidate);
            break;
          }
        }
      }
    }else{
      if(gesture.last&&Math.hypot(x-gesture.last.x,y-gesture.last.y)<0.45)return;
      const [u,v]=rotatePoint(clamp(x/bounds.width),clamp(y/bounds.height),-rotation);
      const pressure=gesture.type==='pen'&&event.pressure>0&&!stroke.marker
        ?Math.round(4+12*event.pressure):10;
      stroke.points.push(Math.round(u*GRID),Math.round(v*GRID),pressure);
    }
    gesture.last={x,y};
  }
  renderSoon(){
    const active=this.gesture;
    if(active.live){
      if(active.live.host.parentNode===active.node){
        active.live.draw(active);
        return;
      }
      active.live=null;
    }
    if(!active.stroke){
      if(active.erased.size===(active.paintedErasures||0))return;
      active.paintedErasures=active.erased.size;
    }
    if(this.frame)return;
    this.frame=this.doc.defaultView.requestAnimationFrame(()=>{
      this.frame=null;
      const g=this.gesture;
      if(g)this.paint(g.node,g.page,g.rotation);
    });
  }
  move(event){
    if(this.pan?.id===event.pointerId){
      const pan=this.pan;
      pan.host.scrollLeft+=pan.x-event.clientX;
      pan.host.scrollTop+=pan.y-event.clientY;
      pan.x=event.clientX;pan.y=event.clientY;
      return;
    }
    if(this.gesture?.id!==event.pointerId)return;
    if(this.gesture.node.dataset.pageNumber!==String(this.gesture.page)){
      this.finish(true);
      return;
    }
    const samples=event.getCoalescedEvents?.()||[];
    for(const sample of samples)this.sampleEvent(sample);
    this.sampleEvent(event);
    this.renderSoon();
    this.gesture.tip?.move(event,samples);
  }
  end(event,cancelled=false){
    if(this.pan?.id===event.pointerId)this.pan=null;
    if(this.gesture?.id!==event.pointerId)return;
    if(!cancelled)this.sampleEvent(event);
    this.finish(cancelled);
  }
  finish(cancelled=false){
    const g=this.gesture;
    this.gesture=null;
    if(this.frame)this.doc.defaultView.cancelAnimationFrame(this.frame);
    this.frame=null;
    g.tip?.destroy();
    g.live?.clear();
    if(!this.light)this.releasePreview();
    if(g.type==='pen')this.ignorePalmUntil=Date.now()+240;
    if(this.root.hasPointerCapture?.(g.id))this.root.releasePointerCapture(g.id);
    if(!cancelled&&(g.stroke||g.erased.size)){
      const edit={page:g.page,add:g.stroke?[g.stroke]:[],remove:[...g.erased.values()]};
      this.undoStack.push(edit);
      if(this.undoStack.length>100)this.undoStack.shift();
      this.redoStack=[];
      this.commit(edit);
    }
    if(g.node.dataset.pageNumber===String(g.page))this.paint(g.node,g.page,this.session.rotation(g.node));
  }
  history(redo){
    if(this.gesture)return;
    const source=redo?this.redoStack:this.undoStack;
    const edit=source.pop();
    if(!edit)return;
    (redo?this.undoStack:this.redoStack).push(edit);
    this.commit(redo?edit:{page:edit.page,add:edit.remove,remove:edit.add});
    this.session.schedulePaint();
  }
  commit(edit){
    this.pending.push(edit);
    this.update();
    const path=this.session.path;
    this.plugin.fire(async()=>{
      try{
        await this.plugin.inkStore.save(path,edit);
      }catch(error){
        this.undoStack=[];
        this.redoStack=[];
        this.update();
        throw Error('Não foi possível salvar a escrita. '+error.message);
      }finally{
        this.pending.shift();
        for(const session of this.plugin.sessions.values())if(session.path===path)session.schedulePaint();
      }
    });
  }
  destroy(){
    if(this.gesture)this.finish();
    this.releasePreview();
    if(this.frame)this.doc.defaultView.cancelAnimationFrame(this.frame);
    this.popover.remove();
    this.root.classList.remove('pdfm-writing');
    for(const layer of this.root.querySelectorAll('.pdfm-ink'))layer.remove();
  }
}

module.exports={InkController,InkStore,applyEdit,hitStroke};
