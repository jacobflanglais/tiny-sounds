'use strict';
// A player owns their selection and preferences. The collection is shared by the household.
const Players = (() => {
  function snapshot(board,prefs) {
    const {players, ...settings}=prefs;
    return {settings, ids:board.filter(i=>i.active!==false).map(i=>i.id)};
  }
  function select(board,ids,limit) {
    const selected=[...new Set(ids)].map(id=>board.find(item=>item.id===id)).filter(Boolean).slice(0,limit);
    return [...selected.map(i=>({...i,active:true})),...board.filter(i=>!selected.includes(i)).map(i=>({...i,active:false}))];
  }
  function switchTo(board,prefs,target) {
    const players=[...prefs.players.filter(p=>p.settings.playerId!==target.settings.playerId),snapshot(board,prefs)];
    const settings={...target.settings,players};
    return {board:select(board,target.ids,settings.toddler?6:12),prefs:settings};
  }
  function valid(prefs) {
    if (!prefs || typeof prefs!=='object') return false;
    if (prefs.playerId!==undefined && (typeof prefs.playerId!=='string'||!prefs.playerId)) return false;
    if (prefs.playerName!==undefined && typeof prefs.playerName!=='string') return false;
    const players=prefs.players??[];
    if (!Array.isArray(players)||players.length>7) return false;
    const ids=new Set([prefs.playerId || 'home']);
    for (const player of players) {
      const s=player?.settings;
      if (!s || s.players || typeof s.playerId!=='string' || !s.playerId || ids.has(s.playerId) ||
          typeof s.playerName!=='string' || !Array.isArray(s.favorites) || s.favorites.some(id=>typeof id!=='string') || !Array.isArray(player.ids) ||
          player.ids.length>12 || player.ids.some(id=>typeof id!=='string') ||
          !Number.isFinite(s.maxVolume) || s.maxVolume<.15 || s.maxVolume>.85) return false;
      ids.add(s.playerId);
    }
    return true;
  }
  return {snapshot,select,switchTo,valid};
})();
if(typeof module!=='undefined') module.exports=Players;
