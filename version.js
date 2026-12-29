/* Aiguillage selon le compte : testeur -> beta/, tous les autres -> version utilisateur.
   Ajouter ?public à l'adresse pour voir la version utilisateur avec un compte testeur. */
(async()=>{
  const T=['8dbb05756fb8979c00f13fbaaea61d5613f3bfbf72dbc7ff373d2cb259290b1a','d4782ac6c5402bf5978aafcbe2666dcc0bd521b6ca279dc271310c9add03d733','3a4f6c13345338fe083fb304cf79301fd7ce9887d401b61e74faa9cc140aec2f','ffa616ce93fa0cb46dca753597d33439d84bc99b79553b7a65218f5db16ae892'];
  try{
    const u=window.BLAUTH&&BLAUTH.user();if(!u||!u.email)return;
    if(/[?&]public\b/.test(location.search))sessionStorage.setItem('bl.public','1');
    const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(u.email.trim().toLowerCase()));
    const h=[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
    const test=T.includes(h)&&!sessionStorage.getItem('bl.public'),beta=/\/beta\//.test(location.pathname);
    if(test&&!beta)location.replace('beta/'+location.hash);
    else if(!test&&beta)location.replace('../'+location.hash);
  }catch(e){}
})();
