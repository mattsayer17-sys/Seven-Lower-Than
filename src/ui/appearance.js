import { $, esc } from './dom.js';
import { BACKS, FELTS, applyBack, applyFelt, save, store } from './state.js';
import { backURI } from './deck-art.mjs';
import { selected, equip, unlockedFinishes } from './collection.js';

const names = {shiphead:'Shiphead', red:'Claret', blue:'Atlantic', midnight:'Midnight',
  green:'Emerald', burgundy:'Burgundy', navy:'Navy', slate:'Slate'};
const field = {deck:'back',felt:'felt'};
const active = kind => {
  const id = selected(kind).id;
  return id === 'base' ? store.settings[field[kind]] : id;
};
function choices(kind) {
  const palette = kind === 'deck' ? BACKS : FELTS;
  return Object.entries(palette).map(([id,colors]) => ({
    id, colors, name:names[id], image:kind === 'deck' ? backURI(id) : null
  })).concat(unlockedFinishes(kind));
}
function group(kind, title) {
  const value = active(kind);
  const buttons = choices(kind).map(({id,name,image,colors}) => {
    const bg = image ? image+' center/contain no-repeat' : 'radial-gradient(ellipse at 40% 30%,'+colors.join(',')+')';
    return `<button type="button" data-finish="${id}" title="${esc(name)}" aria-label="${esc(name)}"
      aria-pressed="${value===id}"><i style="background:${esc(bg)}"></i></button>`;
  });
  return `<div class="finishGroup" role="group" aria-label="${title}" data-style="${kind}">
    <strong>${title}</strong><span aria-live="polite"></span><div>${buttons.join('')}</div></div>`;
}
export function tableChoices() {
  return `<section id="tableChoices">
    <div class="feltSample" aria-hidden="true"><i></i><i></i><i></i></div>
    ${group('felt','Felt')}${group('deck','Card backs')}
    <button class="lnk" id="classicTable">Restore original table</button></section>`;
}
function choose(kind,id) {
  const palette = kind === 'deck' ? BACKS : FELTS;
  if (!Object.hasOwn(palette,id)) return equip(kind,id);
  store.settings[field[kind]] = id;
  // Also clear a saved pack choice while its entitlement check is pending.
  equip(kind,'base');
  if (kind === 'deck') applyBack(); else applyFelt();
  save();
}
export function bindChoices() {
  const root = $('#tableChoices');
  const groups = root.querySelectorAll('[data-style]');
  function update() {
    const sample = root.querySelector('.feltSample');
    const css = getComputedStyle($('#table'));
    for (const key of ['--backimg','--f1','--f2','--f3']) sample.style.setProperty(key,css.getPropertyValue(key));
    for (const group of groups) {
      const value = active(group.dataset.style);
      for (const btn of group.querySelectorAll('button')) {
        const on = btn.dataset.finish === value;
        btn.setAttribute('aria-pressed',String(on));
        if (on) group.querySelector('span').textContent = btn.title;
      }
    }
  }
  for (const group of groups) group.onclick = e => {
    const btn = e.target.closest('[data-finish]');
    if (!btn) return;
    choose(group.dataset.style,btn.dataset.finish);
    update();
  };
  $('#classicTable').onclick = () => {
    choose('felt','green');
    choose('deck','shiphead');
    update();
  };
  update();
}
