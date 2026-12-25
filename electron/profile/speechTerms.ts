// Names from the resume and job description, such as employers and products. The speech service gets
// them as hints, because it hears "Genesys Cloud" as everyday words otherwise. Pure code, unit tested.

import { findTechnologies } from './profileText';

const MOST_TERMS = 40;
const WORD = String.raw`[A-Z][A-Za-z0-9]*(?:[&.+#/'-][A-Za-z0-9]+)*[+#]*`;
const NAME = new RegExp(String.raw`(?<![\w@./-])${WORD}(?: ${WORD}){0,2}(?![\w@])`, 'g');
const NOT_NAMES = new Set(('January February March April May June July August September October November December Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec '
    + 'Present Current I The A An And Our We You In At On For With To Of As By Company Client Role Location Responsibilities Requirements Qualifications Skills Experience Education '
    + 'Summary Projects Project Certifications Bachelor Master University College Technology Technologies Tools Environment Remote Full-time Preferred Required Email Phone LinkedIn GitHub').split(' '));

export function speechTerms(text: string): string[] {
    const found = new Map<string, { count: number; sure: boolean }>();
    for (const line of text.split(/\r?\n/)) {
        const body = line.replace(/^[\s\p{P}\p{S}]+/u, '');
        const bullet = body !== line.trimStart();
        if (!/[a-z]/.test(body) || /@|https?:|www\./.test(body)) continue; // headings and contact lines
        for (const match of body.matchAll(NAME)) {
            const words = match[0].split(' ');
            // "- Built Genesys flows": the first word of a sentence has a capital anyway, and in a list it is mostly a verb
            const first = match.index === 0 || /[.!?:]\s*$/.test(body.slice(0, match.index));
            if (match.index === 0 && words.length > 1 && (bullet || /(ed|ing)$/.test(words[0]))) words.shift();
            while (words.length && NOT_NAMES.has(words[0])) words.shift();
            while (words.length && NOT_NAMES.has(words[words.length - 1])) words.pop();
            const name = words.join(' ');
            if (name.length < 3) continue;
            const seen = found.get(name) ?? { count: 0, sure: false };
            seen.count++;
            seen.sure ||= !first || words.length > 1;
            found.set(name, seen);
        }
    }
    const names = [...found].filter(([, n]) => n.sure).sort((a, b) => b[1].count - a[1].count).map(([name]) => name);
    const all = [...findTechnologies(text).filter(t => t.length > 2).slice(0, MOST_TERMS / 2), ...names];
    const seen = new Set<string>();
    return all.filter(term => !seen.has(term.toLowerCase()) && seen.add(term.toLowerCase())).slice(0, MOST_TERMS);
}
