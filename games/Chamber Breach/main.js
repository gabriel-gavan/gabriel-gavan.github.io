import { GameScene } from './GameScene.js';
import { CONFIG } from './config.js';
import { PERKS } from './PerkManager.js';
import { LORE_DATA } from './LoreData.js';

// translated text (shared game helper /js/game-i18n.js); English when a key is missing
const L = (k, fb, vars) => {
    let v = window.GI18N ? window.GI18N.t(k, vars) : '';
    if (!v || v === k) { v = fb; Object.keys(vars || {}).forEach(n => { v = v.split('{' + n + '}').join(vars[n]); }); }
    return v;
};
// facilities, perks and lore entries are module data created before the translations arrive: translate them in place
function localizeData() {
    CONFIG.FACILITIES.forEach(f => { f.name = L('cbx_fac_' + f.id + '_n', f.name); f.desc = L('cbx_fac_' + f.id + '_d', f.desc); });
    Object.values(PERKS).forEach(list => list.forEach(p => {
        p.name = L('cbx_perk_' + p.id + '_n', p.name); p.description = L('cbx_perk_' + p.id + '_d', p.description);
    }));
    LORE_DATA.forEach(e => {
        e.title = L('cbx_lore_' + e.id + '_t', e.title); e.content = L('cbx_lore_' + e.id + '_c', e.content); e.author = L('cbx_lore_' + e.id + '_a', e.author);
    });
    document.querySelectorAll('.module-item .cost').forEach(el => {
        const m = el.textContent.match(/(\d+)/);
        if (m) el.textContent = m[1] === '1' ? L('cbx_cost1', 'COST: 1 CORE') : L('cbx_cost_n', 'COST: {n} CORES', { n: m[1] });
    });
}

// Initialize the game
// several screens are filled in when the scene is built: wait (briefly) for the translations first
Promise.race([window.GI18N ? window.GI18N.ready : Promise.resolve(), new Promise(r => setTimeout(r, 2500))]).then(() => {
    try { localizeData(); } catch (e) { console.warn('data translation skipped', e); }
    const game = new GameScene();
    window.game = game; // Make accessible to Player UI updates
});

console.log('Chamber Breach Initialized');
