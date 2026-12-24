const http=require("http"),fs=require("fs"),path=require("path"),pw=require("playwright");
const T={".js":"text/javascript",".html":"text/html",".css":"text/css",".wasm":"application/wasm",".json":"application/json"};
const srv=http.createServer((q,r)=>fs.readFile(path.join("dist",q.url.replace(/\/$/,"/index.html")),(e,d)=>{r.writeHead(e?404:200,{"content-type":T[path.extname(q.url)]||"text/html"});r.end(d)})).listen(0,async()=>{
const u=`http://localhost:${srv.address().port}/`;
async function go(name,{audio,handle,gl=true,opfs}){const b=await pw.chromium.launch({channel:"chromium",args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});let gone=false;b.on("disconnected",()=>gone=true);try{const p=await b.newPage({viewport:{width:640,height:360}});if(!gl)await p.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null});await p.goto(u);
if(audio){await p.waitForFunction(()=>/ready/.test(document.getElementById("load").textContent),null,{timeout:60000});await p.locator(".mood").first().click();await p.waitForFunction(()=>document.getElementById("welcome").classList.contains("gone"),null,{timeout:60000});await p.waitForTimeout(1500)}
if(opfs||handle)await p.evaluate(async(keep)=>{const h=await(await navigator.storage.getDirectory()).getDirectoryHandle("A",{create:true});if(keep){const f=flowstation.ideas.folder;window.showDirectoryPicker=async()=>h;await f.choose()}},!!handle);
await p.reload();await p.waitForTimeout(3000);await p.evaluate(()=>flowstation.ideas.loaded);console.log("PROBE",name,"ok",await p.evaluate(()=>flowstation.ideas.folder.name))}catch(e){console.log("PROBE",name,"FAILED browser gone:",gone,e.message.split("\n")[0])}await b.close().catch(()=>{})}
for(let k=0;k<2;k++){await go("plain",{});await go("audio",{audio:1});await go("audio-nogl",{audio:1,gl:false});await go("opfs only",{opfs:1});await go("handle",{handle:1});await go("audio+handle",{audio:1,handle:1})}
srv.close()});
