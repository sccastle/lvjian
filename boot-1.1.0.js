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
const message=s=>{$('msg').textContent=s}
let saved
try{saved=JSON.parse(localStorage.getItem(keyName));if(!saved&&localStorage.getItem(noteName))throw Error()}catch{message('本机数据无法读取，请检查浏览器存储设置。');$('submit').disabled=true;return}
if(saved){
 $('setup').hidden=$('repeat').hidden=$('repoentry').hidden=$('help').hidden=true
 $('renew').hidden=false;$('renew').onclick=()=>{$('setup').hidden=!$('setup').hidden;$('renew').textContent=$('setup').hidden?'更换只读令牌':'取消更换'}
 $('heading').textContent='打开滤见';$('intro').textContent='解锁后，自动读取最新一期日报。'
 $('passLabel').textContent='本机解锁口令';$('pass').placeholder='输入本机口令';$('submit').textContent='解锁'
}
$('login').onsubmit=async event=>{
 event.preventDefault()
 if($('submit').disabled)return
 const pass=$('pass').value
 if(!saved&&pass!==$('again').value)return message('两次输入的口令不一致')
 $('submit').disabled=true
 let failure='连接失败，请检查网络后重试。'
 try{
  message('正在解锁…')
  const salt=saved?bin(saved.salt):rand(16),key=await derive(pass,salt)
  let cfg={source:$('source').value.trim().toLowerCase()}
  if(saved){
   failure='本机口令不匹配，或本机数据已损坏。'
   cfg=JSON.parse(await open(key,saved,keyName))
  }
  if(!$('setup').hidden) cfg.pat=$('token').value.trim()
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
  const bundle=await gh('/contents/reader/mobile-v1.1.0.b64?ref=main')
  failure='阅读器校验失败，请刷新或联系维护者。'
  const bytes=bin(atob(bundle.content).trim().replace(/\s/g,''))
  if(await digest(bytes)!=='0wtq2ZnthAqHz5ac44ftosEMrZFLIvz1I5etIVxD7Ds=')throw Error()
  const zip=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const {css,js}=await new Response(zip).json()
  if(await digest(utf8.encode(js))!=='kMMIXfI85wP21G2YCiaw68hka8IauyZgAYX3BaIfIVI=')throw Error()
  failure='本机观察记录无法解锁，已停止以保护原记录。'
  let prior=localStorage.getItem(noteName)
  const initial=prior?await open(key,JSON.parse(prior),noteName):null
  failure='请允许此网站保存加密记录，然后重试。'
  if(!saved||!$('setup').hidden)localStorage.setItem(keyName,JSON.stringify({salt:encode64(salt),...await seal(key,JSON.stringify(cfg),keyName)}))
  let queue=Promise.resolve()
  function persist(json){
    queue=queue.catch(()=>{}).then(async()=>{
      const next=JSON.stringify(await seal(key,json,noteName))
      if(localStorage.getItem(noteName)!==prior)throw Error('changed')
      localStorage.setItem(noteName,next);prior=next
    })
    return queue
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
  const lock=async()=>{await queue.catch(()=>{});location.reload()}
  $('login').reset()
  window.lvBridge=Object.freeze({initial,day,persist,lock,flush:()=>queue})
  $('design').textContent=css;document.documentElement.dataset.theme='light'
  document.body.innerHTML='<div id="app"></div><div id="layer"></div><div id="toast" role="status"></div>'
  const code=document.createElement('script');code.textContent=js;document.body.appendChild(code);code.remove()
  if(!$('app').children.length)document.body.textContent='浏览器不支持此版本，请用新版 Chrome 重新打开。'
 }catch(e){
  if(!$('submit'))return
  $('submit').disabled=false
  message(({401:'令牌已失效，请更换只读令牌。',403:'权限或访问频率受限，请检查授权。',404:'找不到私人阅读器，请检查仓库授权及文件。',repo:'仓库私密性或主分支不符合要求，已停止。'})[e.message]||failure)
 }
}
})()
