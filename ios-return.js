// System browser only. The PKCE verifier stays in the app. No tokens cross this bridge.
(() => {
  const root='https://jacobflanglais.github.io/tiny-sounds/';
  if(location.origin+location.pathname!==root)return;
  const challenge=new URLSearchParams(location.hash.slice(1)).get('ios-google');
  const key='tiny-sounds-ios-login';
  if(challenge && /^[\w-]{43}$/.test(challenge)){
    sessionStorage.setItem(key,String(Date.now()));
    const auth=new URL('https://bxsqiyejccberzderjhk.supabase.co/auth/v1/authorize');
    auth.search=new URLSearchParams({provider:'google',redirect_to:root,code_challenge:challenge,code_challenge_method:'s256'});
    window.iosRedirecting=true;
    location.replace(auth.href);
    return;
  }
  const age=Date.now()-Number(sessionStorage.getItem(key));
  if(!Number.isFinite(age) || age<0 || age>600000)return;
  sessionStorage.removeItem(key);
  const code=new URLSearchParams(location.search).get('code');
  window.iosRedirecting=true;
  history.replaceState(null,'',root);
  location.replace('tinysounds-ios://oauth/return'+(code && /^[\w-]{10,512}$/.test(code)?'?code='+encodeURIComponent(code):'?error=cancelled'));
})();
