'use strict';
const Learning = (() => {
  function level(choice,results) {
    if(choice==='easy')return 0;
    if(choice==='medium')return 1;
    if(choice==='challenge')return 2;
    const recent=results.slice(0,8);
    const hits=recent.filter(Boolean).length;
    if(hits>=7)return 2;
    return hits>=3 && hits>=recent.length*.6 ? 1 : 0;
  }
  function pool(items,level,favorites,history) {
    const preferred=items.filter(i=>favorites.includes(i.id)||history.includes(i.id));
    const first=preferred.sort((a,b)=>history.filter(id=>id===b.id).length-history.filter(id=>id===a.id).length)[0];
    const rest=items.filter(item=>item!==first);
    for(let i=rest.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [rest[i],rest[j]]=[rest[j],rest[i]];
    }
    return (first?[first,...rest]:rest).slice(0,[2,4,8][level]);
  }
  return {level,pool};
})();
if(typeof module!=='undefined')module.exports=Learning;
