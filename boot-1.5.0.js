(async()=>{
'use strict';
const $=s=>document.getElementById(s), keyName='lvjian.private.v1', noteName=keyName+'.notes';
if(window.top!==window.self){document.body.textContent='请直接打开滤见网址';return}
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{});
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();const install=$('install');if(!install)return;
 install.hidden=false;install.onclick=()=>{install.hidden=true;event.prompt()}
});
const utf8=new TextEncoder(),decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b)
function encode64(b){const a=new Uint8Array(b);let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s)}
const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const digest=async a=>encode64(await crypto.subtle.digest('SHA-256',a))
const rand=n=>crypto.getRandomValues(new Uint8Array(n))
async function derive(password,salt){
 const material=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function seal(key,data,name){
 const iv=rand(12)
 const c=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(name)},key,utf8.encode(data))
 return {iv:encode64(iv),data:encode64(c)}
}
async function open(key,box,name){
 return decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bin(box.iv),additionalData:utf8.encode(name)},key,bin(box.data)))
}
// Opt-in, per browser profile. No key bytes or passphrases in localStorage.
const deviceFlag=keyName+'.device', dbName='lvjian-unlock-v1'
function keySlot(mode,value){
 return new Promise((resolve,reject)=>{
   let done=false,tx,db
   const finish=(err,result)=>{
    if(done)return
    done=true;clearTimeout(timer);if(db)db.close()
    if(err)reject(err);else resolve(result)
   }
   const timer=setTimeout(()=>{try{tx?.abort()}catch{}finish(Error('storage'))},4000)
   try{
    const req=indexedDB.open(dbName,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('keys')
    req.onerror=req.onblocked=()=>finish(Error('storage'))
    req.onsuccess=()=>{
     db=req.result
     if(done){db.close();return}
     try{
      tx=db.transaction('keys',mode==='get'?'readonly':'readwrite')
      const slot=tx.objectStore('keys')
      const result=mode==='put'?slot.put(value,'reader'):mode==='get'?slot.get('reader'):slot.delete('reader')
      tx.onabort=()=>finish(Error('storage'))
      tx.oncomplete=()=>finish(null,result.result)
     }catch(err){finish(err)}
    }
   }catch(err){finish(err)}
 })
}
function remembered(){return !!saved&&localStorage.getItem(deviceFlag)===saved.salt}
async function forget(){
 localStorage.removeItem(deviceFlag)
 await keySlot('delete')
}
async function remember(key,salt,box){
 if(key.extractable||key.algorithm.name!=='AES-GCM')throw Error('storage')
 localStorage.removeItem(deviceFlag)
 await keySlot('put',key)
 try{
  const check=await keySlot('get')
  if(!check||check.extractable)throw Error('storage')
  await open(check,box,keyName)
  localStorage.setItem(deviceFlag,salt)
 }catch(e){await forget();throw e}
}

const message=s=>{$('msg').textContent=s}
let saved
try{saved=JSON.parse(localStorage.getItem(keyName));if(!saved&&localStorage.getItem(noteName))throw Error()}catch{message('本机数据无法读取，请检查浏览器存储设置。');$('submit').disabled=true;return}
if(saved){
 $('setup').hidden=$('repeat').hidden=$('repoentry').hidden=$('help').hidden=true
 $('renew').hidden=false;$('renew').onclick=()=>{$('setup').hidden=!$('setup').hidden;$('renew').textContent=$('setup').hidden?'更换只读令牌':'取消更换'}
 $('heading').textContent='打开滤见';$('intro').textContent='解锁后，自动读取最新一期日报。'
 $('passLabel').textContent='本机解锁口令';$('pass').placeholder='输入本机口令';$('submit').textContent='解锁'
}
$('remember').checked=false
$('login').onsubmit=event=>{event.preventDefault();return enter(null)}
async function enter(stored){
 if($('submit').disabled)return
 const pass=$('pass').value
 if(!saved&&pass!==$('again').value)return message('两次输入的口令不一致')
 $('submit').disabled=true
 let failure='连接失败，请检查网络后重试。'
 try{
  message('正在解锁…')
  const salt=saved?bin(saved.salt):rand(16),key=stored||await derive(pass,salt)
  let cfg={source:$('source').value.trim().toLowerCase()}
  if(saved){
   failure='本机口令不匹配，或本机数据已损坏。'
   cfg=JSON.parse(await open(key,saved,keyName))
  }
  if(!stored&&!$('setup').hidden) cfg.pat=$('token').value.trim()
  if(await digest(utf8.encode(cfg.source))!=='JjUVHF+CNE+sWiNd9OIWLnSVqMSj30/31FEjBC+OrDQ=') {failure='请检查日报仓库名，无需填写账号和网址。';throw Error()}
  if(!/^github_pat_[A-Za-z0-9_]{30,}$/.test(cfg.pat)){failure='请使用仅限日报仓库的 GitHub 细粒度只读令牌。';throw Error()}
  const repo='sccastle/'+cfg.source
  async function gh(path){
   const res=await fetch('https://api.github.com/repos/'+repo+path,{headers:{Authorization:'Bearer '+cfg.pat,Accept:'application/vnd.github+json'},credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)})
   if(!res.ok)throw Error(String(res.status))
   return res.json()
  }
  async function verify(){
   const meta=await gh('')
   if(meta.private!==true||meta.default_branch!=='main'||meta.full_name!==repo)throw Error('repo')
  }
  message('核对私有仓库…')
  failure='无法访问 GitHub，请检查网络或授权。'
  await verify()
  const bundle=await gh('/contents/reader/mobile-v1.5.0.b64?ref=main')
  failure='阅读器校验失败，请刷新或联系维护者。'
  const bytes=bin(atob(bundle.content).trim().replace(/\s/g,''))
  if(await digest(bytes)!=='fvhR/KAnfcSAEiK7YGsK6Yrw+E1BSOS7UK1xZ48JuqI=')throw Error()
  const zip=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const {css,js}=await new Response(zip).json()
  if(await digest(utf8.encode(js))!=='HLhSz2xkNQx0biMlXFSOO2PVXwkFPbhFDA3M6xO20qc=')throw Error()
  failure='本机观察记录无法解锁，已停止以保护原记录。'
  let prior=localStorage.getItem(noteName)
  const initial=prior?await open(key,JSON.parse(prior),noteName):null
  failure='请允许此网站保存加密记录，然后重试。'
  if(!saved||!$('setup').hidden){
   const next={salt:encode64(salt),...await seal(key,JSON.stringify(cfg),keyName)}
   localStorage.setItem(keyName,JSON.stringify(next));saved=next
  }
  const preference=on=>on?remember(key,saved.salt,saved):forget()
  let failedOpt=false
  if(!stored&&!$('remember').checked&&remembered())await forget()
  if(!stored&&$('remember').checked){
    try{await preference(true)}catch{failedOpt=true}
  }
  let queue=Promise.resolve()
  function persist(json){
    queue=queue.catch(()=>{}).then(async()=>{
      const next=JSON.stringify(await seal(key,json,noteName))
      if(localStorage.getItem(noteName)!==prior)throw Error('changed')
      localStorage.setItem(noteName,next);prior=next
    })
    return queue
  }
  async function catalog(){
   await verify()
   const root=await gh('/git/trees/main')
   const folder=root.tree?.find(v=>v.type==='tree'&&v.path==='reports')
   if(!/^[a-f0-9]{40}$/.test(folder?.sha||''))throw Error('index')
   const list=await gh('/git/trees/'+folder.sha+'?recursive=1')
   if(list.truncated||!Array.isArray(list.tree))throw Error('index')
   return list.tree.filter(v=>v.type==='blob'&&/^(research|macro|ai|kimi|evening)\/20\d\d-\d\d-\d\d\.md$/.test(v.path)).map(v=>v.path)
  }

  async function day(d){
   if(!/^20\d\d-\d\d-\d\d$/.test(d)||d>new Date(Date.now()+28800000).toISOString().slice(0,10))throw Error('date')
   await verify()
   const {sha}=await gh('/commits/main')
   if(!/^[a-f0-9]{40}$/.test(sha))throw Error('network')
   const records=await Promise.all(['research','macro','ai','kimi','evening'].map(async k=>{
     try{
      const path='reports/'+k+'/'+d+'.md',item=await gh('/contents/'+path+'?ref='+sha)
      if(item.path!==path||item.type!=='file'||item.encoding!=='base64'||item.size>400000)return {k,status:'invalid'}
      return {k,status:'ok',body:decode(bin(item.content.replace(/\s/g,''))),hash:item.sha}
     }catch(e){return {k,status:e.message==='404'?'missing':'failed'}}
   }))
   return {day:d,records,sha}
  }
  const lock=async()=>{
    await queue.catch(()=>{})
    if(remembered())await forget()
    location.reload()
  }
  $('login').reset()
  window.lvBridge=Object.freeze({initial,day,catalog,persist,lock,preference,remembered,flush:()=>queue})
  $('design').textContent=css;document.documentElement.dataset.theme='light'
  document.body.innerHTML='<div id="app"></div><div id="layer"></div><div id="toast" role="status"></div>'
  const code=document.createElement('script');code.textContent=js;document.body.appendChild(code);code.remove()
  if(failedOpt)alert('当前浏览器无法保存免输设置。下次请继续使用本机口令。')
  if(!$('app').children.length)document.body.textContent='浏览器不支持此版本，请用新版 Chrome 重新打开。'
 }catch(e){
  if(!$('submit'))return
  if(stored){
   if(e.name==='OperationError'||e.name==='InvalidAccessError')await forget().catch(()=>{})
   $('login').hidden=false;$('renew').hidden=false
   $('auto').hidden=true
   $('forget').hidden=!remembered()
   $('remember').checked=remembered()
   $('intro').textContent='自动打开失败，可刷新重试，或输入本机口令。'
  }
  $('submit').disabled=false
  message(({401:'令牌已失效，请更换只读令牌。',403:'权限或访问频率受限，请检查授权。',404:'找不到私人阅读器，请检查仓库授权及文件。',repo:'仓库私密性或主分支不符合要求，已停止。'})[e.message]||failure)
 }
}

$('forget').onclick=async()=>{
 try{await forget();$('remember').checked=false;$('forget').hidden=true;message('已关闭本机免输。')}
 catch{message('未能清除本机密钥，请检查浏览器存储。')}
}
if(remembered()){
 $('login').hidden=true;$('renew').hidden=true;$('auto').hidden=false
 $('intro').textContent='正在读取私人日报…'
 let deviceKey
 try{deviceKey=await keySlot('get')}catch{}
 if(deviceKey&&deviceKey.extractable===false&&deviceKey.algorithm?.name==='AES-GCM'){
   await enter(deviceKey)
 }else{
   await forget().catch(()=>{})
   $('login').hidden=false;$('renew').hidden=false;$('auto').hidden=true
   $('intro').textContent='本机免输不可用，请用原口令解锁。'
 }
}
})()

