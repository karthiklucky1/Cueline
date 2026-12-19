// Text rules for Cueline's automatic answers.
// Pure functions, no Electron imports, so they can be unit tested.

export type ContentCue = 'chat' | 'screen';

const FILLERS = new Set([
    'so', 'okay', 'ok', 'alright', 'all', 'right', 'and', 'um', 'uh', 'umm', 'uhh', 'well',
    'great', 'cool', 'now', 'then', 'next', 'perfect', 'good', 'nice', 'yeah', 'yes', 'sure', 'thanks', 'thank', 'you',
]);

const INTERROGATIVES = new Set([
    'what', 'whats', "what's", 'why', 'how', 'hows', "how's", 'when', 'where', 'who', 'whom', 'whose', 'which',
    'can', 'could', 'would', 'will', 'do', 'does', 'did', 'is', 'are', 'was', 'were',
    'have', 'has', 'had', 'should', 'shall', 'may', 'might', 'am',
]);

// Requests that are questions even without a question mark.
const REQUEST_CUES: RegExp[] = [
    /\btell (me|us) (about|more|how|why|what|a bit|a little)\b/,
    /\bwalk (me|us) through\b/,
    /\b(explain|describe|elaborate on)\b/,
    /\btalk (me |us )?(about|through)\b/,
    /\bgive (me|us) (an? )?(example|overview|sense|rundown|quick)\b/,
    /\b(how|what|why) (would|do|did|will|can|could) you\b/,
    /\b(can|could|would) you (please )?(tell|walk|explain|describe|share|show|write|code|implement|design|solve|go)\b/,
    /\b(design|implement|write|code|build|solve|optimi[sz]e) (a|an|the|me|this|that|some)\b/,
    /\bhave you (ever )?(worked|used|built|done|had|led|handled|faced|dealt)\b/,
    /\bwhat'?s your (experience|approach|take|background|favorite|biggest|greatest)\b/,
    /\bany questions for (me|us)\b/,
    /\bi'?d like (you )?to (hear|know|understand)\b/,
];

// Check-ins that end in "?" but don't need an answer from Cueline.
const NOT_REAL_QUESTIONS: RegExp[] = [
    /^(right|okay|ok|yeah|yes|no|correct|sure|cool|great|alright|really|hello|hi)\??$/,
    /\b(does that make sense|you know what i mean|can you hear me|are you there|is that clear|sounds? good|you know|got it|make sense|are we good|shall we (start|begin)|ready to (start|begin)|can you see (me|my video)|is my audio)\??$/,
];

const CHAT_CUES: RegExp[] = [
    /\b(in|into|on|to|through|over) (the|our) chat\b/,
    /\bchat (box|window|panel|section)\b/,
    /\b(pasted|posted|dropped|sent|sending|send|put|typed|typing|shared|sharing|share|check|look at)\b[^.?!]{0,40}\bchat\b/,
    /\bchat\b[^.?!]{0,30}\b(link|message|question|snippet|code|problem)\b/,
];

const SCREEN_CUES: RegExp[] = [
    /\bshar(e|ing) (my|the|this) screen\b/,
    /\b(on|at) (my|the) screen\b/,
    /\bcan you see (this|it|my screen|the screen|what i'?m sharing)\b/,
    /\b(take a )?look at (this|my|the) (code|diagram|chart|graph|slide|screen|page|document|doc|question|problem|snippet|design|table|query)\b/,
    /\b(this|the following|the attached) (code|diagram|chart|graph|slide|snippet|table|query)\b/,
    /\bi'?(m|ll) (pull|bring)(ing)? up\b/,
];

const COMPARE_STOPWORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'so', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'about', 'from', 'by', 'as', 'into', 'through',
    'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'yours', 'it', 'its', 'this', 'that', 'these', 'those', 'there', 'here',
    'is', 'are', 'was', 'were', 'be', 'been', 'do', 'does', 'did', 'have', 'has', 'had', 'can', 'could', 'would', 'will', 'should', 'may', 'might',
    'what', 'whats', 'how', 'why', 'when', 'where', 'who', 'which',
    // generic request words, so rephrasings of the same question match
    'tell', 'walk', 'explain', 'describe', 'talk', 'give', 'example', 'please', 'mind', 'again', 'just', 'like', 'kind', 'sort',
    'okay', 'ok', 'so', 'um', 'uh', 'well', 'right', 'yeah', 'bit', 'little', 'more', 'some', 'any', 'once', 'repeat', 'mean', 'meant', 'asking',
]);

export function words(text: string): string[] {
    return text.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean);
}

export function splitSentences(text: string): string[] {
    return text
        .replace(/\s+/g, ' ')
        .split(/(?<=[.?!])\s+/)
        .map(s => s.trim())
        .filter(Boolean);
}

export function lastSentences(text: string, n: number): string {
    return splitSentences(text).slice(-n).join(' ');
}

function stripLeadingFillers(sentence: string): string[] {
    const w = words(sentence);
    let i = 0;
    while (i < w.length && FILLERS.has(w[i])) i++;
    return w.slice(i);
}

/** True when a single sentence reads like something the candidate should answer. */
export function isQuestionSentence(sentence: string): boolean {
    const s = sentence.trim();
    if (!s) return false;
    const lower = s.toLowerCase();
    if (NOT_REAL_QUESTIONS.some(r => r.test(lower))) return false;

    const core = stripLeadingFillers(s);
    if (s.endsWith('?') && core.length >= 3) return true;
    if (core.length >= 4 && INTERROGATIVES.has(core[0])) return true;
    return REQUEST_CUES.some(r => r.test(lower));
}

/** Looks at the end of what the interviewer said (the last two sentences). */
export function isLikelyQuestion(turnText: string): boolean {
    return splitSentences(turnText).slice(-2).some(isQuestionSentence);
}

/** "I put it in the chat" -> 'chat'; "take a look at my screen" -> 'screen'. Chat wins if both. */
export function detectContentCue(text: string): ContentCue | null {
    const lower = text.toLowerCase();
    if (CHAT_CUES.some(r => r.test(lower))) return 'chat';
    if (SCREEN_CUES.some(r => r.test(lower))) return 'screen';
    return null;
}

function compareTokens(text: string): Set<string> {
    return new Set(words(text).map(w => w.replace(/'s$/, '')).filter(w => w.length > 1 && !COMPARE_STOPWORDS.has(w)));
}

/** 0..1 overlap of the meaningful words in two questions. */
export function questionSimilarity(a: string, b: string): number {
    const A = compareTokens(a), B = compareTokens(b);
    if (A.size === 0 || B.size === 0) return 0;
    let inter = 0;
    A.forEach(t => { if (B.has(t)) inter++; });
    const union = A.size + B.size - inter;
    const jaccard = inter / union;
    const containment = inter / Math.min(A.size, B.size);
    // Containment only counts when the shorter question still says something specific.
    return Math.max(jaccard, Math.min(A.size, B.size) >= 3 ? containment * 0.9 : 0);
}

export const REPEAT_THRESHOLD = 0.6;

export function isRepeatOf(question: string, previous: string): boolean {
    return questionSimilarity(question, previous) >= REPEAT_THRESHOLD;
}
