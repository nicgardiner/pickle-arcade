// Every visible string is written once as an [English, Portuguese] pair, so nothing can miss a translation.
let lang = 'en';
export const setLang = l => { lang = l === 'pt' ? 'pt' : 'en'; };
export const getLang = () => lang;
export const T = (en, pt) => (lang === 'pt' ? pt : en);
export const L = pair => (Array.isArray(pair) ? pair[lang === 'pt' ? 1 : 0] : pair ?? '');
