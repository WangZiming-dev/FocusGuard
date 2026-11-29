/** 帮助页 */
import { $ } from '../utils.js';
import { STATES, CLASS_LIST } from '../constants.js';

export function createHelpPage() {
  return {
    onShow() {
      $('#stateHelp').innerHTML = CLASS_LIST.map((c) => {
        const s = STATES[c];
        return `<div class="state-item"><i style="background:${s.color}">${s.icon}</i><div><b>${s.label}</b><span>${s.desc}</span></div></div>`;
      }).join('');
    }
  };
}
