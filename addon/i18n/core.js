// Translations. The English text is the key: OC.t('Chime armed') gives it in
// the player's language, or in English when it is not translated.
// Placeholders: OC.t('{n} km', { n: 3 }). Plurals: OC.tn(one, other, n, vars),
// where a language gives { one, few, many, other } (Intl.PluralRules forms).
// Each language file adds OC.I18N.<code> = { 'English text': 'translation' }.
// Used by the content scripts, the analysis page and the Python HTML reports
// (English only there).
'use strict';

var OC = globalThis.OC || {};
globalThis.OC = OC;

OC.I18N = OC.I18N || {};
OC.LANGS = [
  ['en', 'English'], ['fr', 'Français'], ['ru', 'Русский'], ['pt', 'Português (Brasil)'],
  ['ja', '日本語'], ['es', 'Español'], ['eo', 'Esperanto'],
];

// The language in use: the player's choice (settings.lang), else the browser's.
OC.lang = function () {
  const pref = (OC.settings && OC.settings.lang) || OC.pageLang || 'auto';
  if (pref !== 'auto' && OC.LANGS.some(([c]) => c === pref)) return pref;
  const nav = String((globalThis.navigator && navigator.language) || 'en').toLowerCase().split('-')[0];
  return OC.LANGS.some(([c]) => c === nav) ? nav : 'en';
};

OC.fill = (text, vars) => (vars ? String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : String(text));

OC.t = function (text, vars) {
  const dict = OC.I18N[OC.lang()];
  const got = dict && dict[text];
  return OC.fill(typeof got === 'string' && got ? got : text, vars);
};

OC.tn = function (one, other, n, vars) {
  const lang = OC.lang();
  const dict = OC.I18N[lang];
  const got = dict && dict[one];
  const all = Object.assign({ n }, vars);
  if (got && typeof got === 'object') {
    let form = 'other';
    try { form = new Intl.PluralRules(lang === 'eo' ? 'en' : lang).select(n); } catch (e) { /* old browser */ }
    return OC.fill(got[form] || got.other, all);
  }
  if (typeof got === 'string' && got) return OC.fill(got, all);
  return OC.fill(n === 1 ? one : other, all);
};

// A page's static text: elements with data-i18n (their text) and
// data-i18n-title (their title), the English text being the key.
OC.translatePage = function (root) {
  root.querySelectorAll('[data-i18n]').forEach((node) => {
    if (!node.dataset.i18nKey) node.dataset.i18nKey = node.textContent.replace(/\s+/g, ' ').trim();
    node.textContent = OC.t(node.dataset.i18nKey);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((node) => {
    if (!node.dataset.i18nTitleKey) node.dataset.i18nTitleKey = node.getAttribute('title') || '';
    node.title = OC.t(node.dataset.i18nTitleKey);
  });
};
