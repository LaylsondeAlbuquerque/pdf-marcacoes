const fs=require('node:fs');
const path=require('node:path');
const root=__dirname;
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const inline=source=>'(()=>{const module={exports:{}};const exports=module.exports;\n'+source+'\nreturn module.exports;})()';
const license=read('vendor/pdf-lib.LICENSE.md').replace(/\*\//gu,'* /');
const library='/* @cantoo/pdf-lib 2.11.1\n'+license+'\n*/\n'+read('vendor/pdf-lib.min.js').replace(/^\/\/# sourceMappingURL=.*$/gmu,'');
const tags=read('pdf-tags.js').replace("require('./core')","core").replace("require('./vendor/pdf-lib.min.js')",()=>inline(library));
const ink=read('ink.js').replace("require('./core')","core");
const main=read('main.js').replace("require('./core')",()=>inline(read('core.js')))
  .replace("require('./ink')",()=>inline(ink))
  .replace("require('./pdf-tags')",()=>inline(tags));
fs.writeFileSync(path.join(root,'dist/main.js'),main);
for(const f of ['manifest.json','styles.css'])fs.copyFileSync(path.join(root,f),path.join(root,'dist',f));
console.log('Build completo: dist/main.js, manifest.json, styles.css');
