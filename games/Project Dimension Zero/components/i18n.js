// Translated interface text: uses the shared game helper (/js/game-i18n.js, loaded by index.html).
// English fallback when a key is missing. Puzzle question and answer stay in English (the ciphers use English letters).
export const T = (k, fb, vars) => {
  let v = window.GI18N ? window.GI18N.t(k, vars) : '';
  if (!v || v === k) { v = fb; Object.keys(vars || {}).forEach(n => { v = v.split('{' + n + '}').join(vars[n]); }); }
  return v;
};

// Puzzle title, description and hints: keys pdzp_<id without dash>_t / _d / _h<i> (see lang/*.json).
export const localizePuzzle = (p) => {
  const id = String(p.id || '').replace(/-/g, '');
  return Object.assign({}, p, {
    title: T('pdzp_' + id + '_t', p.title),
    description: T('pdzp_' + id + '_d', p.description),
    hints: (p.hints || []).map((h, i) => T('pdzp_' + id + '_h' + i, h)),
  });
};
