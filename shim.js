/* Couche d'indépendance : remplace les services de Claude par le navigateur et les clés de l'utilisateur. */
(function(){
  const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v);return true}catch(e){return false}}};
  const cfg=()=>{try{return JSON.parse(LS.get('bl.cfg')||'{}')}catch(e){return {}}};
  const CFGK=['provider','aiKey','orsKey','model'];
  const cfgPick=c=>{const o={};CFGK.forEach(k=>{if(c[k])o[k]=c[k]});return o};
  const cfgPush=()=>{try{if(typeof sess!=='undefined'&&sess&&sess.user)rest('docs?on_conflict=user_id,path',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({path:'cfgsync/keys',data:cfgPick(cfg()),updated_at:new Date().toISOString()})}).catch(()=>{})}catch(e){}};
  window.BLCFG={get:cfg,set:o=>{LS.set('bl.cfg',JSON.stringify({...cfg(),...o}));cfgPush()}};

  /* ---- Compte (Supabase, facultatif) ---- */
  const SU={url:(window.BL_SUPA_URL||'').replace(/\/$/,''),key:window.BL_SUPA_KEY||''};
  const configured=!!(SU.url&&SU.key);
  let sess=null;try{sess=JSON.parse(LS.get('bl.sess')||'null')}catch(e){}
  const DAY=86400000;
  if(sess){if(sess.until&&sess.until<Date.now()){sess=null;try{localStorage.removeItem('bl.sess')}catch(e){}}else if(sess.keep){sess.until=Date.now()+30*DAY;LS.set('bl.sess',JSON.stringify(sess))}}
  const saveSess=x=>{sess=x;if(x)LS.set('bl.sess',JSON.stringify(x));else{try{localStorage.removeItem('bl.sess')}catch(e){}}};
  async function gotrue(path,body,tok){
    const r=await fetch(SU.url+'/auth/v1/'+path,{method:'POST',headers:{apikey:SU.key,'content-type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{})},body:JSON.stringify(body||{})});
    const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.msg||j.error_description||j.message||'Erreur de connexion'),{status:r.status,body:j});return j}
  const mkSess=j=>({access:j.access_token,refresh:j.refresh_token,exp:Math.floor(Date.now()/1000)+(j.expires_in||3600),user:{id:j.user&&j.user.id,email:j.user&&j.user.email}});
  async function token(){
    if(!sess)return null;
    if(sess.exp-60<Date.now()/1000){try{const j=await gotrue('token?grant_type=refresh_token',{refresh_token:sess.refresh});{const n=mkSess(j);n.keep=sess.keep;n.until=sess.until;saveSess(n)}}catch(e){if(e.status===400||e.status===401){saveSess(null);return null}}}
    return sess&&sess.access}
  window.BLAUTH={configured,token,user:()=>sess&&sess.user,
    async signIn(email,pw,keep){const j=await gotrue('token?grant_type=password',{email,password:pw});const n=mkSess(j);n.keep=keep!==false;n.until=Date.now()+(n.keep?30:1)*DAY;saveSess(n)},
    async signUp(email,pw,keep){const j=await gotrue('signup',{email,password:pw});if(j.access_token){const n=mkSess(j);n.keep=keep!==false;n.until=Date.now()+(n.keep?30:1)*DAY;saveSess(n);return {ok:true}}return {ok:false,confirm:true}},
    async reset(email){await gotrue('recover',{email})},
    signOut(){saveSess(null);try{localStorage.removeItem('bl.lock')}catch(e){}}};

  /* ---- Verrouillage Face ID / Touch ID (WebAuthn, sur cet appareil) ---- */
  const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u))),unb64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
  const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
  window.BLLOCK={
    enabled:()=>!!LS.get('bl.lock'),
    async available(){try{return !!(window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())}catch(e){return false}},
    async enable(name){
      const c=await navigator.credentials.create({publicKey:{challenge:rnd(32),rp:{name:'Bitum Leader',id:location.hostname},user:{id:rnd(16),name:name||'moi',displayName:name||'Bitum Leader'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'preferred'},timeout:60000}});
      LS.set('bl.lock',b64(c.rawId))},
    disable(){try{localStorage.removeItem('bl.lock')}catch(e){}},
    async unlock(){
      const id=LS.get('bl.lock');if(!id)return true;
      await navigator.credentials.get({publicKey:{challenge:rnd(32),allowCredentials:[{type:'public-key',id:unb64(id)}],userVerification:'required',rpId:location.hostname,timeout:60000}});
      return true}};
  async function rest(path,opt){
    const t=await token();if(!t)throw new Error('offline-session');
    const r=await fetch(SU.url+'/rest/v1/'+path,{...opt,headers:{apikey:SU.key,Authorization:'Bearer '+t,'content-type':'application/json',...(opt&&opt.headers)}});
    if(!r.ok)throw new Error('rest '+r.status);return r.status===204?null:r.json().catch(()=>null)}

  /* ---- Stockage : copie locale + synchro avec le compte ---- */
  const DBK=sess&&sess.user&&sess.user.id?'bl.db.'+sess.user.id:'bl.db';
  const loadDb=()=>{try{return JSON.parse(LS.get(DBK)||'{}')}catch(e){return {}}};
  let mem=loadDb();const lis=[];
  const saveDb=()=>{if(!LS.set(DBK,JSON.stringify(mem)))throw Object.assign(new Error('storage'),{code:'storage'})};
  const snapDoc=(c,id)=>({id,exists:!!(mem[c]&&mem[c][id]),data:()=>JSON.parse(JSON.stringify((mem[c]&&mem[c][id])||{})),metadata:{fromCache:false}});
  const notify=()=>lis.slice().forEach(f=>{try{f()}catch(e){}});
  const up=(c,id,d)=>{if(sess)rest('docs?on_conflict=user_id,path',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({path:c+'/'+id,data:d,updated_at:new Date().toISOString()})}).catch(()=>{})};
  const docRef=path=>{const [c,id]=path.split('/');return {
    set:async d=>{(mem[c]=mem[c]||{})[id]=JSON.parse(JSON.stringify(d));saveDb();up(c,id,mem[c][id]);notify()},
    get:async()=>snapDoc(c,id),
    delete:async()=>{if(mem[c])delete mem[c][id];saveDb();if(sess)rest('docs?path=eq.'+encodeURIComponent(c+'/'+id),{method:'DELETE'}).catch(()=>{});notify()},
    onSnapshot:(cb)=>{const f=()=>cb(snapDoc(c,id));lis.push(f);setTimeout(f,0);return()=>{const i=lis.indexOf(f);if(i>=0)lis.splice(i,1)}}}};
  const colRef=(c,ord,lim)=>({
    orderBy:(f,dir)=>colRef(c,[f,dir||'asc'],lim),limit:n=>colRef(c,ord,n),
    _docs(){let ids=Object.keys(mem[c]||{});let ds=ids.map(id=>snapDoc(c,id));if(ord){const [f,dir]=ord;ds.sort((a,b)=>{const x=a.data()[f],y=b.data()[f];return (x<y?-1:x>y?1:0)*(dir==='desc'?-1:1)})}if(lim)ds=ds.slice(0,lim);return ds},
    get(){return Promise.resolve({docs:this._docs()})},
    onSnapshot(cb){const f=()=>cb({docs:this._docs(),metadata:{fromCache:false}});lis.push(f);setTimeout(f,0);return()=>{const i=lis.indexOf(f);if(i>=0)lis.splice(i,1)}}});
  const DB={doc:docRef,collection:c=>colRef(c)};
  async function pull(){
    if(!sess)return;
    try{
      const rows=await rest('docs?select=path,data&limit=5000');
      if(rows&&rows.length){
        const cr=rows.find(r=>r.path==='cfgsync/keys');
        if(cr&&cr.data){const loc=cfg(),add={};CFGK.forEach(k=>{if(!loc[k]&&cr.data[k])add[k]=cr.data[k]});if(Object.keys(add).length)LS.set('bl.cfg',JSON.stringify({...loc,...add}))}
        else if(cfgPick(cfg()).aiKey||cfgPick(cfg()).orsKey)cfgPush();
        const m={};rows.forEach(r=>{if(r.path.indexOf('cfgsync/')===0)return;const [c,id]=r.path.split('/');(m[c]=m[c]||{})[id]=r.data});
        let g={};try{g=JSON.parse(LS.get('bl.db')||'{}')}catch(e){}
        Object.keys(mem||{}).forEach(c=>{g[c]=Object.assign({},g[c]||{},mem[c])});
        const miss=[];Object.keys(g).forEach(c=>Object.keys(g[c]).forEach(id=>{if(!(m[c]&&m[c][id])){(m[c]=m[c]||{})[id]=g[c][id];miss.push({path:c+'/'+id,data:g[c][id],updated_at:new Date().toISOString()})}}));
        for(let i=0;i<miss.length;i+=100)await rest('docs?on_conflict=user_id,path',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(miss.slice(i,i+100))});
        mem=m;saveDb()}
      else{
        // compte vide : on y envoie les données locales de l'appareil (invité) s'il y en a
        let g={};try{g=JSON.parse(LS.get('bl.db')||'{}')}catch(e){}
        Object.keys(mem||{}).forEach(c=>{g[c]=Object.assign({},g[c]||{},mem[c])});
        const flat=[];Object.keys(g).forEach(c=>Object.keys(g[c]).forEach(id=>flat.push({path:c+'/'+id,data:g[c][id],updated_at:new Date().toISOString()})));
        if(flat.length){for(let i=0;i<flat.length;i+=100)await rest('docs?on_conflict=user_id,path',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(flat.slice(i,i+100))});mem=g;saveDb()}
      }
    }catch(e){}
  }
  window.BLDB={
    export(){return JSON.stringify({app:'bitum-leader',version:1,exportedAt:new Date().toISOString(),db:mem})},
    import(txt,replace){const j=JSON.parse(txt);if(!j||!j.db)throw new Error('Fichier non reconnu');if(replace)mem={};for(const c of Object.keys(j.db)){mem[c]=mem[c]||{};Object.assign(mem[c],j.db[c]);if(sess)Object.keys(j.db[c]).forEach(id=>up(c,id,j.db[c][id]))}saveDb();notify();return Object.keys(j.db).map(c=>c+' : '+Object.keys(j.db[c]).length).join(', ')}
  };
  const ready=pull();

  /* ---- Téléchargement ---- */
  const DL={save:async({filename,data})=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}));a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800)}};

  /* ---- Dictée vocale ---- */
  let DICT=null;const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(SR){let rec=null,fin=[],st=[];DICT={
    onFinal:f=>fin.push(f),onState:f=>st.push(f),
    start:async()=>{rec=new SR();rec.lang='fr-FR';rec.interimResults=false;rec.continuous=true;
      rec.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)fin.forEach(f=>f({text:e.results[i][0].transcript}))};
      rec.onend=()=>st.forEach(f=>f({state:'idle'}));rec.onerror=()=>st.forEach(f=>f({state:'idle'}));rec.start()},
    stop:async()=>{try{rec&&rec.stop()}catch(e){}}}}

  /* ---- IA avec la clé de l'utilisateur ---- */
  const TIER={anthropic:{quick:'claude-haiku-5-5',default:'claude-sonnet-5-5',complex:'claude-sonnet-5-6'},openai:{quick:'gpt-4o-mini',default:'gpt-4o',complex:'gpt-4o'}};
  const err=(code,message,text)=>Object.assign(new Error(message||code),{code,text});
  async function shrink(blob){
    return new Promise((res,rej)=>{const img=new Image(),u=URL.createObjectURL(blob);
      img.onload=()=>{const m=1600,k=Math.min(1,m/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',.85).split(',')[1])};
      img.onerror=()=>{URL.revokeObjectURL(u);rej(err('image_rejected'))};img.src=u})}
  async function sse(resp,onEvent){
    const rd=resp.body.getReader(),dec=new TextDecoder();let buf='';
    for(;;){const {done,value}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;
      while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(line.startsWith('data:')){const d=line.slice(5).trim();if(d&&d!=='[DONE]'){try{onEvent(JSON.parse(d))}catch(e){}}}}}}
  async function sample(input,opts){
    opts=opts||{};const c=cfg(),prov=c.provider||'anthropic',key=c.aiKey;
    if(!key)throw err('no_key');
    const tier=opts.modelTier||'default',model=c.model||TIER[prov][tier]||TIER[prov].default;
    let msgs=typeof input==='string'?[{role:'user',content:input}]:input.map(m=>({role:m.role,content:m.content}));
    const imgs=opts.images&&opts.images.length?await Promise.all([...opts.images].map(shrink)):[];
    let text='',sources=[];
    const upd=()=>opts.onText&&opts.onText({text,delta:''});
    try{
      if(prov==='anthropic'){
        if(imgs.length){const last=msgs[msgs.length-1];msgs=msgs.slice(0,-1).concat([{role:'user',content:imgs.map(d=>({type:'image',source:{type:'base64',media_type:'image/jpeg',data:d}})).concat([{type:'text',text:last.content}])}])}
        const body={model,max_tokens:4096,stream:true,messages:msgs};
        if(opts.webSearch)body.tools=[{type:'web_search_20250305',name:'web_search',max_uses:5}];
        const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',signal:opts.signal,headers:{'x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true','content-type':'application/json'},body:JSON.stringify(body)});
        if(r.status===401||r.status===403)throw err('bad_key');if(r.status===429)throw err('rate_limited');if(!r.ok){let m='';try{m=(await r.json()).error.message}catch(e){}throw err('upstream_error',m)}
        await sse(r,ev=>{
          if(ev.type==='content_block_delta'&&ev.delta&&ev.delta.type==='text_delta'){text+=ev.delta.text;upd()}
          if(ev.type==='content_block_start'&&ev.content_block&&ev.content_block.type==='web_search_tool_result'&&Array.isArray(ev.content_block.content))ev.content_block.content.forEach(x=>{if(x.url&&!sources.some(s=>s.url===x.url))sources.push({url:x.url,title:x.title})});
          if(ev.type==='error')throw err('upstream_error',ev.error&&ev.error.message)});
      }else{
        if(imgs.length){const last=msgs[msgs.length-1];msgs=msgs.slice(0,-1).concat([{role:'user',content:[{type:'text',text:last.content}].concat(imgs.map(d=>({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+d}})))}])}
        const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',signal:opts.signal,headers:{Authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({model,stream:true,messages:msgs})});
        if(r.status===401||r.status===403)throw err('bad_key');if(r.status===429)throw err('rate_limited');if(!r.ok){let m='';try{m=(await r.json()).error.message}catch(e){}throw err('upstream_error',m)}
        await sse(r,ev=>{const d=ev.choices&&ev.choices[0]&&ev.choices[0].delta;if(d&&d.content){text+=d.content;upd()}});
      }
    }catch(e){if(e&&e.name==='AbortError')throw err('cancelled');if(e&&e.code)throw e;throw err('upstream_error','Connexion impossible : '+(e&&e.message||''),text)}
    return {text,truncated:false,sources};
  }
  sample.json=async(input,opts)=>{
    const p=typeof input==='string'?input+'\n\nRéponds uniquement avec du JSON valide, sans texte autour.':input;
    const r=await sample(p,{...(opts||{}),onText:null});let t=r.text.replace(/```json|```/g,'');
    const a=t.search(/[\[{]/),b=Math.max(t.lastIndexOf('}'),t.lastIndexOf(']'));
    if(a<0||b<a)throw err('invalid_json');
    try{return JSON.parse(t.slice(a,b+1))}catch(e){throw err('invalid_json')}};
  sample.limits=async()=>{const prov=cfg().provider||'anthropic';return {images:{maxCount:4,mediaTypes:['image/jpeg','image/png','image/webp','image/gif']},webSearch:prov==='anthropic'}};

  window.claude={use:async n=>{if(n==='db')await Promise.race([ready,new Promise(r=>setTimeout(r,8000))]);return ({db:DB,downloads:DL,dictation:DICT,sample:sample}[n]||null)}};
})();
