// Guest data stays on the device. Account data has a separate namespace.
const workshopStore=(()=>{
 const callback = new URLSearchParams(location.hash.slice(1));
 const confirmed=callback.has('access_token') && callback.get('type')==='signup';
 const authError=callback.has('error_description');
 if(callback.has('access_token')||authError)history.replaceState(null,'',location.pathname+location.search);

 const profile='cw:active', progress='c-workshop-progress-v1';
 let owner='';
 try{owner=localStorage.getItem(profile)||''}catch{}
 const prefix=owner?'cw:'+owner+':':'';
 const dirty=prefix+'pending:';
 let request=()=>{};
 function queue(item,on){
  if(!owner)return;
  localStorage.setItem(dirty+item,JSON.stringify({on,id:crypto.randomUUID()}));request()
 }
 function put(key,value){
  if((localStorage.getItem(profile)||'')!==owner){location.reload();return}
  const prior=localStorage.getItem(prefix+key);
  if(key===progress){
   const a=new Set(JSON.parse(prior||'[]')),b=new Set(JSON.parse(value));
   for(const k of new Set([...a,...b]))if(a.has(k)!==b.has(k))queue('lesson-'+k,b.has(k));
  }else if(prior!==value)queue(key,value==='true'||value==='1');
  if(value===null)localStorage.removeItem(prefix+key);else localStorage.setItem(prefix+key,value)
 }
 function readSnapshot(pre){
  const yes=new Set(JSON.parse(localStorage.getItem(pre+progress)||'[]').map(x=>'lesson-'+x));
  for(const k of Object.keys(localStorage)){
   if(!k.startsWith(pre))continue;
   const item=k.slice(pre.length);
   if(/^(cw-point-|c-note-)[a-z0-9-]+$/.test(item)&&['true','1'].includes(localStorage.getItem(k)))yes.add(item)
  }
  return yes
 }
 function merge(rows){
  const old=readSnapshot(prefix),after=new Set(old);
  for(const row of rows)if(!localStorage.getItem(dirty+row.item)){
   if(row.enabled)after.add(row.item);else after.delete(row.item)
  }
  let changed=false;
  for(const k of new Set([...old,...after])){
   if(old.has(k)===after.has(k))continue;
   changed=true;
   if(k.startsWith('lesson-'))continue;
   if(after.has(k))localStorage.setItem(prefix+k,k.startsWith('c-note-')?'true':'1');
   else localStorage.removeItem(prefix+k)
  }
  if(changed)localStorage.setItem(prefix+progress,JSON.stringify([...after].filter(x=>x.startsWith('lesson-')).map(x=>x.slice(7))));
  return changed
 }
 window.addEventListener('storage',e=>{if(e.key===profile)location.reload()});
 async function start(){
  const config=window.workshopConfig;
  if(!config||!window.supabase||location.protocol!=='https:')return;
  const db=supabase.createClient(config.url,config.key,{auth:{storageKey:'cw:session',detectSessionInUrl:false}});
  const dialog=document.createElement('dialog');
  dialog.id='cwLogin';
  dialog.innerHTML='<button type="button" id="cwClose" aria-label="关闭">×</button><h2>学习账号</h2><p id="cwStatus" role="status"></p><form id="cwForm"><label>邮箱<input name="email" type="email" required autocomplete="email"></label><label>密码<input name="password" type="password" required autocomplete="current-password"></label><p>仅限项目成员邮箱注册。首次使用请另设学习密码，点「注册」，查收确认邮件后再登录。请使用至少 8 位的独立密码。</p><label><input type="checkbox" name="bring" checked> 首次登录时合并本机的学习记录</label><p>登录后，已学章节、重点、笔记和问题（含回答）会保存在此账号的 Supabase 数据库。退出后显示本机访客记录。</p><button value="login">登录</button> <button value="register">注册</button></form><div id="cwMember" hidden><p id="cwEmail"></p><p>联网时自动同步。手机和电脑请登录同一邮箱。离线修改会在恢复连接后提交。</p><button id="cwNow">立即同步</button> <button id="cwOut">退出本机登录</button></div>';
  document.body.append(dialog);
  const get=k=>document.getElementById(k),form=get('cwForm'),member=get('cwMember');
  const launch=document.createElement('button');
  launch.id='cwOpen';launch.textContent=owner?'同步中…':'账号登录';
  const host=get('transferBox')||document.querySelector('main')||document.querySelector('#years');
  host.prepend(launch);
  launch.onclick=()=>dialog.showModal();
  get('cwClose').onclick=()=>dialog.close();
  const status=(msg,short)=>{get('cwStatus').textContent=msg;if(short)launch.textContent=short};
  let busy=false,timer;
  function later(){clearTimeout(timer);timer=setTimeout(sync,450)}
  request=later;window.addEventListener('bookchange',later);
  const check=r=>{if(r.error)throw r.error;return r.data};
  async function sync(){
   if(!owner||busy||localStorage.getItem(profile)!==owner)return;
   busy=true;
   try{
    const session=check(await db.auth.getSession()).session;
    if(!session||session.user.id!==owner){
     form.hidden=false;member.hidden=false;status('请重新登录后继续同步。','重新登录');return
    }
    form.hidden=true;member.hidden=false;get('cwEmail').textContent=session.user.email;
    status('正在合并学习记录…','同步中…');
    await window.studyBook?.sync(db,owner);
    const pending=Object.keys(localStorage).filter(k=>k.startsWith(dirty)).map(k=>[k,localStorage.getItem(k)]);
    if(pending.length){
     check(await db.from('workshop_marks').upsert(pending.map(([k,v])=>({owner,item:k.slice(dirty.length),enabled:JSON.parse(v).on})),{onConflict:'owner,item'}));
     for(const [k,v] of pending)if(localStorage.getItem(k)===v)localStorage.removeItem(k)
    }
    const rows=check(await db.from('workshop_marks').select('item,enabled').eq('owner',owner));
    if(localStorage.getItem(profile)!==owner)return;
    if(Object.keys(localStorage).some(k=>k.startsWith(dirty))){later();return}
    if(window.studyBook?.editing()){status('正在编辑，暂缓刷新页面','编辑中');return}
    const changed=merge(rows);
    if(changed){
     const y=scrollY;sessionStorage.setItem('cw:scroll',String(y));location.reload();return
    }
    if(Object.keys(localStorage).some(k=>k.startsWith(dirty))){later();return}
    status('最近同步 '+new Date().toLocaleTimeString(),'已同步 ✓')
   }catch{status('连接未成功，修改保留在本机，联网后会自动重试。','等待同步')}
   finally{busy=false}
  }
  form.onsubmit=async e=>{
   e.preventDefault();
   if(busy)return;
   const register=e.submitter.value==='register',email=form.elements.email.value.trim(),password=form.elements.password.value;
   if(register&&password.length<8){status('注册密码至少 8 位。');return}
   busy=true;status('连接中…');
   try{
    const data=check(register?await db.auth.signUp({email,password,options:{emailRedirectTo:'https://nuomiwanzi12-web.github.io/c-language-workshop/'}}):await db.auth.signInWithPassword({email,password}));
    form.elements.password.value='';
    if(!data.session){status('请查收注册确认邮件，确认后用同一邮箱登录。');return}
    const uid=data.session.user.id, pre='cw:'+uid+':';
    if(!localStorage.getItem(pre+'joined')){
     if(form.elements.bring.checked && !localStorage.getItem('cw:guestClaimed')){
      const guest=[...readSnapshot('')];
      if(guest.length)check(await db.from('workshop_marks').upsert(guest.map(item=>({owner:uid,item,enabled:true})),{onConflict:'owner,item',ignoreDuplicates:true}));
      if(window.studyBook?.importGuest(uid)||guest.length)localStorage.setItem('cw:guestClaimed','1')
     }
     localStorage.setItem(pre+'joined','1')
    }
    const rows=check(await db.from('workshop_marks').select('item,enabled').eq('owner',uid));
    if(!localStorage.getItem(pre+'initialized')){
     const lessons=[];
     for(const {item,enabled} of rows)if(enabled){
      if(item.startsWith('lesson-'))lessons.push(item.slice(7));
      else localStorage.setItem(pre+item,item.startsWith('c-note-')?'true':'1')
     }
     localStorage.setItem(pre+progress,JSON.stringify(lessons));localStorage.setItem(pre+'initialized','1')
    }
    localStorage.setItem(profile,uid);location.reload()
   }catch(err){
    status(({email_address_not_authorized:'请使用项目成员邮箱注册。',invalid_credentials:'邮箱或密码不正确。',email_not_confirmed:'请先确认邮箱。',over_email_send_rate_limit:'邮件发送频繁，请稍后再试。',weak_password:'请换一个更强的密码。'})[err.code]||'连接未成功，请检查网络或稍后再试。本机进度仍保留。')
   }finally{busy=false}
  };
  get('cwNow').onclick=sync;
  get('cwOut').onclick=async()=>{
   if(busy)return;
   try{check(await db.auth.signOut({scope:'local'}));localStorage.removeItem(profile);location.reload()}catch{status('退出失败，请重试。')}
  };
  if(owner){
   const y=sessionStorage.getItem('cw:scroll');if(y!==null){sessionStorage.removeItem('cw:scroll');scrollTo(0,+y)}
   form.hidden=true;member.hidden=false;await sync();
   window.addEventListener('online',sync);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
   setInterval(()=>{if(!document.hidden)sync()},20000)
  }else {status(confirmed?'邮箱已确认，请用学习账号登录。':authError?'邮件链接无效或过期，请重新申请。':'电脑和手机各登录一次，就能同步学习记录。');
  if(confirmed||authError||new URLSearchParams(location.search).get('page')==='account')dialog.showModal()}
 }
 window.addEventListener('pageshow',e=>{if(e.persisted && (localStorage.getItem(profile)||'')!==owner)location.reload()});
 window.addEventListener('DOMContentLoaded',start);
 return {getItem:k=>localStorage.getItem(prefix+k),setItem:put,removeItem:k=>put(k,null)}
})();
