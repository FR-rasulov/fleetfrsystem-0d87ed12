/**
 * Lightweight language detection + Ctrl+Space suggestion helpers.
 *
 * The browser provides the red underline natively (we just enable
 * spellCheck + the right `lang`). We layer a Ctrl+Space dropdown on top
 * because the browser does NOT expose its own suggestions to JS.
 */

const CYRILLIC = /[\u0400-\u04FF]/;

/** Returns 'ru' if the text contains any Cyrillic letter, else 'en'. */
export function detectLang(text: string): 'ru' | 'en' {
  return CYRILLIC.test(text) ? 'ru' : 'en';
}

/** Get the word currently under the caret in an <input> or <textarea>. */
export function getWordAtCaret(el: HTMLInputElement | HTMLTextAreaElement) {
  const value = el.value;
  const caret = el.selectionStart ?? value.length;
  // Walk left & right while characters are letters (incl. Cyrillic) or apostrophe
  const isLetter = (c: string) => /[\p{L}'\-]/u.test(c);
  let start = caret;
  while (start > 0 && isLetter(value[start - 1])) start--;
  let end = caret;
  while (end < value.length && isLetter(value[end])) end++;
  const word = value.slice(start, end);
  return { word, start, end };
}

// Tiny built-in dictionaries — enough to suggest fixes for common typos.
// Production-quality spellcheck is delegated to the browser (red underline);
// this list only powers the manual Ctrl+Space dropdown.
const EN_WORDS = [
  'the','and','for','are','but','not','you','all','any','can','had','her','was','one',
  'our','out','day','get','has','him','his','how','man','new','now','old','see','two',
  'way','who','boy','did','its','let','put','say','she','too','use','about','after',
  'again','before','being','below','between','both','came','come','could','does','done',
  'each','from','give','goes','going','have','here','into','just','know','like','look',
  'made','make','many','more','most','much','must','need','only','open','over','said',
  'same','some','such','take','than','that','them','then','there','these','they','this',
  'those','three','through','time','today','very','want','well','went','were','what',
  'when','where','which','while','will','with','would','your','years','please','thank',
  'thanks','hello','sorry','message','file','image','video','upload','download','attach',
  'attachment','case','vehicle','company','driver','status','payment','invoice','done',
  'pending','closed','opened','active','inactive','tomorrow','yesterday','because',
  'available','schedule','received','delivered','important','required','approved',
];

const RU_WORDS = [
  'и','в','не','на','я','быть','он','с','что','а','по','это','она','этот','к','но',
  'они','мы','как','из','у','который','то','за','свой','что','весь','год','от','так',
  'о','для','ты','же','все','тот','мочь','вы','человек','такой','его','сказать','только',
  'или','ещё','бы','себя','один','как','ему','время','если','самый','когда','другой',
  'вот','говорить','наш','мой','знать','стать','при','чтобы','дело','жизнь','кто','день',
  'рука','раз','работа','где','там','под','можно','после','очень','спасибо','здравствуйте',
  'пожалуйста','привет','сообщение','файл','картинка','видео','загрузить','скачать',
  'прикрепить','вложение','дело','машина','компания','водитель','статус','оплата','счёт',
  'готово','ожидание','закрыто','открыто','активный','неактивный','завтра','вчера',
  'потому','доступно','расписание','получено','доставлено','важно','требуется','одобрено',
];

/** Damerau-style edit distance with cap; returns Infinity beyond `max`. */
function editDistance(a: string, b: string, max = 3): number {
  const al = a.length, bl = b.length;
  if (Math.abs(al - bl) > max) return Infinity;
  const prev = new Array(bl + 1);
  const curr = new Array(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;
  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > max) return Infinity;
    for (let j = 0; j <= bl; j++) prev[j] = curr[j];
  }
  return prev[bl];
}

/**
 * Return up to 5 best suggestions for `word` from a small bilingual
 * dictionary. If word is empty or already an exact match we return [].
 */
export function suggestWord(word: string): string[] {
  if (!word || word.length < 2) return [];
  const lower = word.toLowerCase();
  const lang = detectLang(word);
  const dict = lang === 'ru' ? RU_WORDS : EN_WORDS;
  if (dict.includes(lower)) return [];
  const max = lower.length <= 4 ? 1 : lower.length <= 7 ? 2 : 3;
  const scored: { w: string; d: number }[] = [];
  for (const w of dict) {
    const d = editDistance(lower, w, max);
    if (d <= max) scored.push({ w, d });
  }
  scored.sort((a, b) => a.d - b.d || a.w.length - b.w.length);
  // Preserve original case of the first letter when capitalised
  const cap = word[0] === word[0].toUpperCase();
  return scored.slice(0, 5).map(s => cap ? s.w[0].toUpperCase() + s.w.slice(1) : s.w);
}
