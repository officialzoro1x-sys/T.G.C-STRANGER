const $=id=>document.getElementById(id);
const el=(tag,text,parent,cls)=>{const e=document.createElement(tag);e.textContent=text||'';if(cls)e.className=cls;parent.append(e);return e};
const btn=(text,cls,fn,parent)=>{el('button',text,parent,cls).onclick=fn};
let ac;const unlock=()=>{ac=ac||new (window.AudioContext||window.webkitAudioContext)();ac.resume()};
addEventListener('pointerdown',unlock);addEventListener('keydown',unlock);
function chime(notes){if(!ac||localStorage.getItem('mute'))return;notes.forEach((f,i)=>{const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+i*.12;o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.18,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.5);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.55)})}
let tok=sessionStorage.tok||'',st=null,filled=false,seen=-1,timer;
const toast=t=>{$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toast.x);toast.x=setTimeout(()=>$('toast').hidden=true,3500)};
async function api(p,b){const r=await fetch('/api/admin/'+p,{method:b?'POST':'GET',headers:{'content-type':'application/json',Authorization:'Bearer '+tok},body:b?JSON.stringify(b):undefined});
 if(r.status===401){logout();throw new Error('Session expired, sign in again')}const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Request failed');return j}
const run=async(p,b,msg='Done')=>{try{await api(p,b);toast(msg);await load()}catch(e){toast('Failed: '+e.message)}};
function logout(){sessionStorage.tok='';tok='';clearInterval(timer);$('panel').hidden=true;$('login').hidden=false}
$('go').onclick=async()=>{try{const r=await fetch('/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('email').value,password:$('pass').value})}),j=await r.json();if(!r.ok)return toast(j.error);tok=sessionStorage.tok=j.token;open()}catch{toast('Network error')}};
$('pass').onkeydown=e=>{if(e.key==='Enter')$('go').click()};
$('out').onclick=logout;
function tab(t){document.querySelectorAll('[data-s]').forEach(s=>s.hidden=s.dataset.s!==t);document.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('sel',b.dataset.t===t))}
document.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>tab(b.dataset.t));
const state=v=>{$('c_maintenance').checked=v;$('mstate').textContent=v?'ON: visitors see the black screen':'OFF: the site is open'};
async function load(){try{st=await api('state');if(seen>=0&&st.stats.reports>seen){chime([660,495,660]);toast('New report received')}seen=st.stats.reports;
 if(!filled){filled=true;document.querySelectorAll('[id^=c_]').forEach(e=>{const v=st.config[e.id.slice(2)];if(e.type!=='checkbox')e.value=v||''})}
 state(!!st.config.maintenance);draw()}catch(e){toast(e.message)}}
function open(){$('login').hidden=true;$('panel').hidden=false;tab('dash');load();timer=setInterval(load,5000)}
document.querySelectorAll('.save').forEach(b=>b.onclick=()=>{const o={};b.parentNode.querySelectorAll('[id^=c_]').forEach(e=>{if(e.type!=='checkbox')o[e.id.slice(2)]=e.value.trim()});run('config',o,'Saved')});
$('c_maintenance').onchange=e=>run('config',{maintenance:e.target.checked},e.target.checked?'Maintenance is ON':'Site is live');
const name=id=>((st.users.find(u=>u.id===id)||{}).name)||String(id).slice(0,8);
const banBtn=(id,p)=>st.banned.includes(id)?btn('Unblock','alt',()=>run('ban',{id,on:false}),p):btn('Block','bad',()=>confirm('Block '+name(id)+'?')&&run('ban',{id,on:true}),p);
const photo=(p,u)=>{const i=el('img','',p,'av');if(String(u.photo).startsWith('data:image/'))i.src=u.photo};
const empty=box=>{if(!box.children.length)el('p','Nothing here yet.',box)};
const fmt=n=>n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e3?(n/1e3).toFixed(1)+'K':String(n);
function bars(box,vals,labels,title){const c=el('div','',box,'card'),m=Math.max(1,...vals);el('b',title,c);const row=el('div','',c,'bars');
 vals.forEach((v,i)=>{const col=el('div','',row,'col');col.title=labels[i]+': '+v;const f=el('i','',col);f.style.height=Math.max(3,v/m*100)+'%';el('small',labels[i],col)})}
function drawAn(){const A=$('an');A.textContent='';const a=st.an,t=a.today,T=a.total,live=st.stats.online;
 const hero=el('div','',A,'card hero2');el('small','ONLINE AT THE PEAK (ALL TIME)',hero);const fl=el('div','',hero,'flip');
 String(Math.max(a.peakOnline,live)).split('').forEach(ch=>el('span',ch,fl));el('small','people at the same moment. Today: '+Math.max(t.peak,live)+' · Now: '+live,hero);
 const g=el('div','',A,'grid');
 [['Messages sent',fmt(T.msgs),'Today '+fmt(t.msgs)+' · voice '+fmt(T.voice)],['Messages per minute',String(a.mpm),'Peak '+a.peakMpm],['Visitors today',fmt(t.vis),'Chats started today '+fmt(t.chats)],
  ['Average chat',T.chats?Math.round(T.secs/T.chats/60*10)/10+' min':'-','Total chats '+fmt(T.chats)],['Searching: boys / girls / other',t.m+' / '+t.f+' / '+t.o,'Today']].forEach(([l,v,s])=>{const c=el('div','',g,'card');el('small',l,c);el('h2',v,c);el('small',s,c)});
 const bx=el('div','',A,'grid');bars(bx,a.days.map(d=>d.msgs),a.days.map(d=>d.day.slice(5)),'Messages, last 7 days');
 bars(bx,a.days.map(d=>d.vis),a.days.map(d=>d.day.slice(5)),'Visitors, last 7 days');
 bars(bx,a.hours,a.hours.map((_,i)=>i%3?'':i),'Messages by hour today (Bangladesh time)')}
function draw(){drawAn();
 const S=$('stats');S.textContent='';
 [['Online',st.stats.online],['Waiting',st.stats.waiting],['In chat',st.stats.chatting],['Users',st.stats.users],['Blocked',st.stats.blocked],['Reports',st.stats.reports]].forEach(([l,v])=>{const c=el('div','',S,'card');el('h2',v,c);el('small',l,c)});
 const R=$('reports');R.textContent='';
 st.reports.forEach(r=>{const d=el('div','',R,'card');el('b',name(r.rby)+' reported '+name(r.target),d);el('p',r.why+' · '+new Date(r.t).toLocaleString(),d);
  r.msgs.forEach(m=>el('p',name(m.frm)+': '+m.txt,d));
  const row=el('div','',d,'row');banBtn(r.target,row);btn('Delete report','alt',()=>run('report/delete',{id:r.id}),row)});empty(R);
 const B=$('blocked');B.textContent='';st.banned.forEach(id=>{const d=el('div','',B,'card row');photo(d,st.users.find(u=>u.id===id)||{});el('b',name(id),d);banBtn(id,d)});empty(B);
 const U=$('users');if(U.contains(document.activeElement))return;U.textContent='';const q=$('q').value.toLowerCase();
 st.users.filter(u=>(u.id+u.name).toLowerCase().includes(q)).forEach(u=>{const d=el('div','',U,'card');photo(d,u);const nm=el('input','',d);nm.value=u.name;nm.maxLength=20;
  const g=el('select','',d);['Male','Female','Other'].forEach(x=>el('option',x,g));g.value=u.gender;
  el('small','Last visit: '+new Date(u.seen).toLocaleString()+' · ID '+u.id.slice(0,8),d);
  const row=el('div','',d,'row');btn('Save','',()=>run('user',{id:u.id,name:nm.value,gender:g.value},'Saved'),row);banBtn(u.id,row);
  btn('Remove photo','alt',()=>run('user',{id:u.id,removePhoto:true}),row);btn('Delete','alt',()=>confirm('Delete this profile?')&&run('user',{id:u.id,del:true}),row)});empty(U);
}
$('q').oninput=()=>st&&draw();
if(tok)open();
