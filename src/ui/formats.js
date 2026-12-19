import Shed from '../engine.js';
import Meta from '../rules-meta.js';
import { esc } from './dom.js';
import { RSYM } from './cards.js';

export const formats = {
  classic:['Classic','The original Shiphead experience.'],
  extreme:['Extreme','Two Jokers in play. Follow a Joker with another Joker or at least one red card. Matching black cards can join it.'],
  house:['House Rules','Your game, your rules.']
};

export function formatMenu() {
  return '<div class="formats" role="group" aria-label="Game format">'+Object.entries(formats).map(([key,[title,detail]])=>
    '<button type="button" data-format="'+key+'" aria-label="'+title+'. '+detail+'">'+title+'</button>').join('')+'</div><div class="formatInfo" aria-live="polite"></div>';
}

export function formatInfo(opts) {
  const rules=Shed.makeRuleset(opts);
  const chips=Shed.actionRanks(rules).map(rank=>{
    const e=rules.ranks[rank].effect, desc=esc(Meta.effectText(rules,rank));
    return '<span class="formatCard" aria-label="'+rank+' '+desc+'" title="'+desc+'">'+rank+'<span class="rl-sym '+e+'">'+RSYM[e]+'</span></span>';
  });
  return '<p>'+formats[opts.format || 'house'][1]+'</p><div class="formatCards">'+chips.join('')+'</div>';
}
