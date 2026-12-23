window.studyBook=(()=>{
'use strict';
const ls=localStorage, user=ls.getItem('cw:active')||'', prefix=u=>'journal:v1:'+u+':', key=id=>prefix(user)+id;
const records=u=>Object.keys(ls).filter(k=>k.startsWith(prefix(u))).map(k=>JSON.parse(ls.getItem(k))).filter(Boolean);
let render=()=>{}, editing=()=>false, deferred=false;
function importGuest(uid){
 const guest=records('').filter(x=>!x.removed);
 for(const row of guest)if(!ls.getItem(prefix(uid)+row.id))ls.setItem(prefix(uid)+row.id,JSON.stringify({...row,pending:true}));
 return guest.length
}
async function sync(db,owner){
 if(!owner||owner!==user)return;
 const table=()=>db.from('workshop_entries');
 let changed=false;
 for(let i=0;;i+=100){
  const {data,error}=await table().select('*').eq('owner',owner).order('id').range(i,i+99);
  if(error)throw error;
  for(const row of data){
   const k=key(row.id),old=JSON.parse(ls.getItem(k));
   if(!old||row.modified>old.modified){ls.setItem(k,JSON.stringify(row));changed=true}
  }
  if(data.length<100)break
 }
 if(changed){if(editing())deferred=true;else render()}
 const dirty=records(user).filter(r=>r.pending);
 for(let i=0;i<dirty.length;i+=30){
  const rows=dirty.slice(i,i+30).map(({pending,...r})=>({...r,owner}));
  const {error}=await table().upsert(rows,{onConflict:'owner,id'});
  if(error)throw error;
  for(const row of rows)if(JSON.parse(ls.getItem(key(row.id)))?.modified===row.modified)ls.setItem(key(row.id),JSON.stringify(row))
 }
}
window.addEventListener('DOMContentLoaded',()=>{
 const q=new URLSearchParams(location.search),page=q.get('page')||location.hash.slice(1),hub=document.querySelector('#notebook'),paper=document.querySelector('#answer #source')?.closest('#answer'),lesson=document.querySelector('main.reading #chapters');
 const target=paper||lesson||(!hub&&page&&/^[\w-]+$/.test(page)&&!['home','transfer'].includes(page)&&!document.querySelector('.hero')&&document.querySelector('#library'));
 if(!target&&!hub)return;
 const section=paper?'question='+(document.querySelector('#toc [aria-current="true"]')?.href.split('question=')[1]||q.get('question')):'page='+page;
 const title=document.title.replace(' · C 语言小工坊','');
 const el=(p,tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;p.append(n);return n};
 el(document.head,'style',`
.jr{--wash:color-mix(in srgb,var(--a,#a576ad) 13%,transparent);color:var(--ink,inherit);margin:22px auto;max-width:100%;overflow-wrap:anywhere;line-height:1.65;text-align:left}
.jr *{box-sizing:border-box}
.jr .jrRow{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:9px 0}
.jr a,.jr summary{font-weight:700;color:inherit;cursor:pointer;text-underline-offset:4px}
.jr a:hover,.jr summary:hover{text-decoration:underline}
.jr button,.jr a.jrGo{display:inline-block;cursor:pointer;font:inherit;font-size:14px;font-weight:600;color:inherit;background:var(--wash);border:1px solid transparent;border-radius:24px;padding:7px 15px;text-decoration:none;transition:transform .2s,background .2s}
.jr button:hover,.jr a.jrGo:hover{transform:translateY(-2px);border-color:currentColor}
.jr .jrSheet{background:linear-gradient(115deg,var(--wash),color-mix(in srgb,var(--b,#97c5d1) 10%,transparent));border-radius:9px 26px 14px 22px;padding:clamp(14px,3vw,25px);margin:15px 0;scroll-margin-top:100px}
.jr .jrBody{white-space:pre-wrap;margin:12px 0;font-size:16px;user-select:text}
.jr textarea,.jr input[type=search]{width:100%;max-width:100%;border:1px solid color-mix(in srgb,currentColor 28%,transparent);border-radius:14px;padding:12px;color:inherit;background:color-mix(in srgb,var(--paper,#fff) 60%,transparent);font:inherit;display:block;margin:10px 0;resize:vertical}
.jr details{background:transparent;padding:10px 0;margin:10px 0;border:0;border-top:1px dashed currentColor;box-shadow:none}
.jr summary{display:list-item;padding:4px;background:none}
.jr small{opacity:.82}.jr [hidden]{display:none!important}.jr .jrHit{outline:2px dashed currentColor;outline-offset:3px}
`);
 const root=hub||document.createElement('div');root.classList.add('jr');
 const btn=(p,t,fn)=>{const b=el(p,'button',t);b.type='button';b.onclick=fn;return b};
 const row=p=>el(p,'div','','jrRow'),link=(p,t,url)=>{const a=el(p,'a',t,'jrGo');a.href=url;return a};
 const names={note:'笔记',question:'问题'},kind=page==='notes'?'note':'question';
 function nav(p){
  const bar=row(p);
  if(!hub)for(const k of Object.keys(names))btn(bar,'＋ 记'+names[k],()=>compose(k));
  if(page!=='notes')link(bar,'我的笔记 ↗','./index.html?page=notes');
  if(page!=='questions')link(bar,'我的问题 ↗','./index.html?page=questions')
 }
 if(!hub){
  if(paper)paper.append(root);else target.after(root);
  const top=document.createElement('div');top.className='jr';
  const head=target.querySelector('h2,h3,h4');if(head)head.after(top);else target.prepend(top);
  nav(top);el(root,'h3',paper?'本题手记':'本节手记')
 }
 nav(root);
 el(root,'small',user?'保存后联网自动同步到学习账号。':'当前为访客，保存后仅在本浏览器可见。');
 const composeBox=el(root,'div'),msg=el(root,'div');msg.setAttribute('role','status');
 const filters=el(root,'div'),search=el(filters,'input');search.type='search';search.placeholder='搜索章节或内容';search.setAttribute('aria-label',search.placeholder);
 const label=el(filters,'label'),only=el(label,'input');only.type='checkbox';label.append(' 只看未回答');label.hidden=kind!=='question';filters.hidden=!hub;
 const count=el(root,'small'),list=el(root,'div');
 editing=()=>[...root.querySelectorAll('textarea')].some(n=>n.value!==n.defaultValue);
 function field(p,value,hint){
  const n=el(p,'textarea');n.rows=4;n.maxLength=30000;n.placeholder=hint;n.setAttribute('aria-label',hint);n.defaultValue=value;n.value=value;return n
 }
 function save(old,change,n){
  if((ls.getItem('cw:active')||'')!==user)return alert('登录状态已改变，请先复制内容，再刷新页面。');
  const id=old?.id||crypto.randomUUID(),prev=JSON.parse(ls.getItem(key(id)));
  if(old&&prev?.modified!==old.modified)return alert('这条记录已在别处修改，请先复制内容，再刷新查看。');
  const item={id,section,title,answer:'',removed:false,...old,...change,modified:Math.max(Date.now(),(prev?.modified||0)+1),pending:true};
  try{ls.setItem(key(id),JSON.stringify(item))}catch{return alert('本机存储空间不足，请先复制留存。')}
  if(n)n.defaultValue=n.value;
  if(old)Object.assign(old,item);
  if(item.removed)document.getElementById('jr-'+id)?.remove();
  if(!old)composeBox.replaceChildren();
  msg.textContent=item.removed?'已删除':'已保存 ✓';
  window.dispatchEvent(new Event('bookchange'));
  if(!editing())render();else {
   deferred=true;
   if(old&&!item.removed){
    const box=document.getElementById('jr-'+id);
    if('body' in change){const body=box.querySelector('.jrBody');body.textContent=item.body;body.hidden=body.nextSibling.hidden=false;n.parentNode.remove()}
    else box.querySelector('summary').textContent='Answer · '+(item.answer.trim()?'已回答':'待回答')
   }
  }
 }
 function compose(k){
  if(composeBox.firstChild&&composeBox.dataset.kind===k){composeBox.querySelector('textarea').focus();return}
  if(composeBox.querySelector('textarea')?.value&&!confirm('放弃当前草稿？'))return;
  composeBox.replaceChildren();composeBox.dataset.kind=k;
  const box=el(composeBox,'div','','jrSheet');el(box,'b','记'+names[k]);
  const n=field(box,'',k==='note'?'用自己的话记下要点，也可以粘贴代码…':'哪里还没想明白？先把问题记下来…');
  const bar=row(box);btn(bar,'保存'+names[k],()=>n.value.trim()?save(null,{kind:k,body:n.value},n):n.focus());
  btn(bar,'取消',()=>{if(!n.value||confirm('放弃这份草稿？'))composeBox.replaceChildren()});box.scrollIntoView({block:'center'});n.focus()
 }
 render=()=>{
  if(editing()){deferred=true;return}
  deferred=false;
  const opened=new Set([...list.querySelectorAll('details[open]')].map(d=>d.parentNode.id));
  list.replaceChildren();
  const items=records(user).filter(r=>!r.removed&&(hub?r.kind===kind&&(!only.checked||!r.answer.trim())&&[r.title,r.body,r.answer].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()):r.section===section)).sort((a,b)=>b.modified-a.modified);
  count.textContent=items.length?'共 '+items.length+' 条 · 最近修改在前':hub?(search.value||only.checked?'没有匹配的记录':'还没有'+names[kind]+'，在课程或真题里点击「记'+names[kind]+'」就能添加。'):'还没有记录。';
  if(hub&&!items.length&&!search.value&&!only.checked)link(row(list),'去选一节课 →','./index.html?page=lessons');
  for(const r of items){
   const box=el(list,'div','','jrSheet');box.id='jr-'+r.id;
   el(box,'small',names[r.kind]+'　'+new Date(r.modified).toLocaleString());
   if(hub&&/^(page|question)=[\w-]+$/.test(r.section))link(row(box),r.title+' ↗',(r.section.startsWith('question=')?'papers':'index')+'.html?'+r.section+'&entry='+encodeURIComponent(r.id));
   const body=el(box,'div',r.body,'jrBody'),actions=row(box);
   btn(actions,'编辑',()=>{
    body.hidden=actions.hidden=true;
    const edit=el(box,'div');actions.after(edit);
    const n=field(edit,r.body,'编辑'+names[r.kind]);n.focus();
    btn(edit,'保存修改',()=>n.value.trim()?save(r,{body:n.value},n):n.focus());
    btn(edit,'取消',()=>{edit.remove();body.hidden=actions.hidden=false})
   });
   btn(actions,'删除',()=>{if(confirm('确定删除这条'+names[r.kind]+(r.answer?'和回答':'')+'？'))save(r,{removed:true,body:'',answer:''})});
   if(r.kind==='question'){
    const d=el(box,'details');d.open=opened.has(box.id);
    el(d,'summary','Answer · '+(r.answer.trim()?'已回答':'待回答'));
    const n=field(d,r.answer,'写下你的回答或解题步骤…');
    btn(d,'保存回答',()=>save(r,{answer:n.value},n))
   }
  }
 };
 search.oninput=only.onchange=render;
 root.addEventListener('input',()=>{if(deferred&&!editing())render()});
 window.addEventListener('beforeunload',e=>{if(editing()){e.preventDefault();e.returnValue=''}});
 window.addEventListener('storage',e=>{if(e.key?.startsWith(prefix(user)))render()});
 render();
 if(q.has('entry'))window.addEventListener('load',()=>requestAnimationFrame(()=>{
  const hit=document.getElementById('jr-'+q.get('entry'));if(hit){hit.classList.add('jrHit');hit.scrollIntoView({block:'center'})}
 }))
});
return {sync,importGuest,editing:()=>editing()}
})();
