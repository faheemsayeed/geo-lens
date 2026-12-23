// GEO Lens Pro — word handling shared by the trait reader and the gap analysis.

const STOPWORDS = new Set((
  'a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its ' +
  'just like may me more most my no nor not of on one only or other our out over own she should so some such than that the ' +
  'their them then there these they this those to too under up us very was we were what when where which who whom why will ' +
  'with would you your yours about after all also any because before being best between both each few get here make many much ' +
  'need new now off once same see use used using want way well while good great vs per via ' +
  'der die das und oder ist sind ein eine einer für mit von zu im den dem des auf wie was welche nicht ' +
  'le la les un une des et ou est sont pour avec dans sur qui que quel quelle comment du au aux ce cette pas'
).split(' '));

export const isStopword = w => STOPWORDS.has(w);

/** Lower-case words as written. */
export const words = text => String(text || '').toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || [];

/** Words for matching; a light plural strip so "invoices" matches "invoice". */
export const tokens = text => words(text).map(stem);

function stem(w) {
  w = w.replace(/['’]s$/, '');
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

export const normalizeText = text => ` ${tokens(text).join(' ')} `;

/** The words of a question that carry meaning, without repeats. */
export function keyTerms(question) {
  return [...new Set(tokens(question).filter(w => w.length > 1 && !STOPWORDS.has(w) && !/^20\d\d$/.test(w)))];
}

export function sharedTerms(terms, text) {
  const have = new Set(tokens(text));
  return terms.filter(t => have.has(t)).length;
}
