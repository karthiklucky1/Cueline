// The user often reads Eagle's answer aloud, and the speech service mishears a word here and there
// ("API hookups" for "API lookups"). When a line clearly follows an answer, a word that only sounds
// like the one in the answer is put right. What the user really said differently stays. Pure code, unit tested.

interface Word { raw: string; key: string }

const LEAST_MATCHES = 3;
const LEAST_SHARE = 0.6;
const LEAST_ALIKE = 0.6;
const LONGEST_RUN = 3;
/** Changing one of these could change a fact or turn the meaning around. */
const HANDS_OFF = new Set(('no not never none nothing without cannot zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen '
    + 'seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million first second third half twice once '
    + 'january february march april may june july august september october november december').split(' '));

function wordsOf(text: string): Word[] {
    return text.split(/\s+/).map(raw => ({ raw, key: raw.toLowerCase().replace(/’/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, '') })).filter(w => w.key);
}

const untouchable = ({ key }: Word) => /\d|n't$/.test(key) || key.split('-').some(part => HANDS_OFF.has(part));

function editDistance(a: string, b: string): number {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        row = next;
    }
    return row[b.length];
}

/** Different words that sound alike. Another form of the same word ("routing", "routings") was probably said. */
function misheard(heard: Word[], written: Word[]): boolean {
    if ([...heard, ...written].some(untouchable)) return false;
    const [a, b] = [heard, written].map(run => run.map(w => w.key).join('').replace(/[^\p{L}]/gu, ''));
    if (Math.min(a.length, b.length) < 3) return false;
    if (a !== b && (a.includes(b) || b.includes(a))) return false;
    const stem = (s: string) => s.replace(/(ing|ed|es|s|e|d|ly)$/, '');
    if (a !== b && stem(a) === stem(b)) return false;
    return 1 - editDistance(a, b) / Math.max(a.length, b.length) >= LEAST_ALIKE;
}

/** Pairs of [heard, written] positions that are the same word, for the part of the answer that fits the line best. */
function sameWords(heard: Word[], written: Word[]): [number, number][] {
    const cost = heard.map(() => new Array<number>(written.length + 1).fill(0));
    cost.unshift(new Array<number>(written.length + 1).fill(0)); // the line may start anywhere in the answer
    for (let i = 1; i <= heard.length; i++) {
        cost[i][0] = i;
        for (let j = 1; j <= written.length; j++) {
            const same = heard[i - 1].key === written[j - 1].key;
            cost[i][j] = Math.min(cost[i - 1][j - 1] + (same ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
        }
    }
    let i = heard.length;
    let j = cost[i].indexOf(Math.min(...cost[i]));
    const pairs: [number, number][] = [];
    while (i > 0 && j > 0) {
        const same = heard[i - 1].key === written[j - 1].key;
        if (same && cost[i][j] === cost[i - 1][j - 1]) pairs.unshift([--i, --j]);
        else if (cost[i][j] === cost[i - 1][j - 1] + 1) { i--; j--; }
        else if (cost[i][j] === cost[i - 1][j] + 1) i--;
        else j--;
    }
    return pairs;
}

const START = /^[^\p{L}\p{N}]*/u;
const END = /[^\p{L}\p{N}+#]*$/u;

/** The answer's words, with the punctuation and the capital of what was heard. */
function inPlaceOf(heard: Word[], written: Word[], startsLine: boolean): string {
    const bare = written.map(w => w.raw).join(' ').replace(START, '').replace(END, '');
    const capital = startsLine && /^\p{Lu}/u.test(heard[0].raw);
    return heard[0].raw.match(START)![0] + (capital ? bare[0].toUpperCase() + bare.slice(1) : bare) + heard[heard.length - 1].raw.match(END)![0];
}

export function fixReadAloud(line: string, answers: string[]): string {
    const heard = wordsOf(line);
    if (heard.length <= LEAST_MATCHES) return line;
    let best: { written: Word[]; pairs: [number, number][] } | null = null;
    for (const answer of answers) {
        const written = wordsOf(answer.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/[*`_]/g, ''));
        const pairs = sameWords(heard, written);
        if (!best || pairs.length >= best.pairs.length) best = { written, pairs };
    }
    if (!best || best.pairs.length < LEAST_MATCHES || best.pairs.length / heard.length < LEAST_SHARE) return line;

    const { written, pairs } = best;
    const out: string[] = [];
    let done = 0;
    const between = (fromH: number, toH: number, runs: Word[][]) => {
        const run = heard.slice(fromH, toH);
        const instead = run.length > 0 && run.length <= LONGEST_RUN ? runs.find(w => w.length > 0 && w.length <= LONGEST_RUN && misheard(run, w)) : undefined;
        out.push(...(instead ? [inPlaceOf(run, instead, fromH === 0)] : run.map(w => w.raw)));
        done = toH;
    };
    /** At the edge of a line only one side can be checked, so the next two words there have to fit. */
    const firm = (k: number) => pairs[k + 1] !== undefined && pairs[k + 1][0] === pairs[k][0] + 1 && pairs[k + 1][1] === pairs[k][1] + 1;
    const lengths = [1, 2, 3];
    const [h0, w0] = pairs[0];
    between(0, h0, firm(0) ? lengths.map(n => written.slice(Math.max(0, w0 - n), w0)) : []);
    pairs.forEach(([h, w], k) => {
        out.push(heard[h].raw);
        done = h + 1;
        const next = pairs[k + 1];
        if (next) between(h + 1, next[0], [written.slice(w + 1, next[1])]);
    });
    const [, wEnd] = pairs[pairs.length - 1];
    between(done, heard.length, firm(pairs.length - 2) ? lengths.map(n => written.slice(wEnd + 1, wEnd + 1 + n)) : []);
    return out.join(' ');
}
