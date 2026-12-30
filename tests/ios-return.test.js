const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const script=require('node:fs').readFileSync('ios-return.js','utf8');
function browser(){
  const store=new Map();
  const origin='https://jacobflanglais.github.io';
  return suffix=>{
    const location=new URL(origin+'/tiny-sounds/'+suffix);
    const window={};
    location.replace=target=>{window.target=new URL(target)};
    vm.runInNewContext(script,{location,history:{replaceState(){}},URL,URLSearchParams,window,
      sessionStorage:{setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k)}});
    return window.target;
  };
}
test('iOS sends just a PKCE challenge and returns the auth code once',()=>{
  const visit=browser(), challenge='x'.repeat(43);
  const start=visit('#ios-google='+challenge);
  assert.equal(start.origin,'https://bxsqiyejccberzderjhk.supabase.co');
  assert.equal(start.searchParams.get('code_challenge'),challenge);
  assert.equal(start.searchParams.get('code_challenge_method'),'s256');
  const suffix='?code=abcde12345&other=ignored';
  assert.equal(visit(suffix).href,'tinysounds-ios://oauth/return?code=abcde12345');
  assert.equal(visit(suffix),undefined);
});
test('ordinary web logins, invalid challenges and access tokens never enter iOS code exchange',()=>{
  const visit=browser();
  assert.equal(visit('#ios-google=invalid'),undefined);
  assert.equal(visit('?code=1234567890'),undefined);
  visit('#ios-google='+'y'.repeat(43));
  assert.equal(visit('#access_token=example').href,'tinysounds-ios://oauth/return?error=cancelled');
});
