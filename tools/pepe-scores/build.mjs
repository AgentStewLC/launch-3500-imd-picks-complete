// Run from repo root after editing game rules or free-scores.mjs. Keep both Pages outputs aligned.
import {readFile,writeFile} from 'node:fs/promises';
const build=async (get,base,service) => {
 const lib='backend/protocol/vendor/noble-hashes-1.8.0/';
 let bundle='// PEPE RUN practice verifier. Rebuild with tools/pepe-scores/build.mjs.\n/*\n'+(await get(lib+'LICENSE')).trim()+'\n*/\nconst practiceEngine = (()=>{\n';
 const parts=[['U64',lib+'_u64.js','rotlBH,rotlBL,rotlSH,rotlSL,split'],['Util',lib+'utils.js','abytes,aexists,anumber,aoutput,clean,createHasher,createXOFer,Hash,swap32IfBE,toBytes,u32'],['HashLib',lib+'sha3.js','keccak_256'],['Rng','game/course-rng.mjs','assertCourseSeed,courseDraw,practiceSeed'],['Codec','game/replay-codec.mjs','MAX_RUN_TICKS,MAX_CHECKPOINT_BYTES,MAX_OBSTACLES,validateInputs,parseBoundedJSON,decodeInputs'],['Physics','game/engine.mjs','replay']];
 const bindings={'_u64.js':'U64','utils.js':'Util','sha3.js':'HashLib','course-rng.mjs':'Rng','replay-codec.mjs':'Codec'};
 for(const [id,path,fields] of parts) {
   const code=(await get(path)).replace(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/gm,(_,names,p)=>'const {'+names+'}='+bindings[p.split('/').pop()]+';').replace(/^export (?:\{.*|default .*);?\s*$/gm,'').replace(/^export /gm,'').replace(/\/\/# sourceMappingURL=.*$/gm,'');
   bundle+='const '+id+'=(()=>{\n'+code+'\nreturn {'+fields+'};\n})();\n';
 }
 bundle+='return {replay:Physics.replay,decodeInputs:Codec.decodeInputs,MAX_RUN_TICKS:Codec.MAX_RUN_TICKS};\n})();\n';
 return base.trimEnd()+'\n\n'+service.trimEnd()+'\n\n'+bundle;
};
const read=file=>readFile(file,'utf8');
const prefix= (await read('web/public/_worker.js')).split('// Free practice only.')[0];
const output=await build(p=>read('web/public/play/'+p),prefix,await read('tools/pepe-scores/free-scores.mjs'));
for(const dir of ['web/public','dist']) await writeFile(dir+'/_worker.js',output);
