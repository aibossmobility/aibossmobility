'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('all local runtime require dependencies are included in Docker COPY manifest',()=>{
 const root=path.resolve(__dirname,'..');
 const files=new Set(fs.readFileSync(path.join(__dirname,'Dockerfile'),'utf8').split(/\r?\n/).filter(x=>x.startsWith('COPY ')).flatMap(line=>line.trim().split(/\s+/).slice(1,-1)));
 for(const file of files){
  if(!/\.(?:c?js)$/.test(file))continue;
  const body=fs.readFileSync(path.join(root,file),'utf8');
  for(const m of body.matchAll(/require\(['"]([.][.\/]?[^'"]*)['"]\)/g)){
   const candidate=path.posix.normalize(path.posix.join(path.posix.dirname(file),m[1]));
   assert.ok([candidate,candidate+'.js',candidate+'.cjs'].some(x=>files.has(x)),file+' imports missing runtime dependency '+m[1]);
  }
 }
 assert.ok(files.has('executive-hq/marketing-snapshot.cjs'));
});
