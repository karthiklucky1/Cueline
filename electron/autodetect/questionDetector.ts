// Text rules for Eagle's automatic answers.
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
    // Still a question when speech-to-text mishears the verb ("join me about yourself")
    /(?<!\b(told|telling|reminded) )\b(me|us) about (yourself|your (background|experience|journey|career|current|last|previous|role)|a time|the time)\b/,
    /\bintroduce yourself\b/,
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

// Check-ins that end in "?" but don't need an answer from Eagle.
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
    // greetings and transitions around a question
    'hi', 'hello', 'thanks', 'thank', 'joining', 'today', 'start', 'sorry', 'first', 'next', 'last', 'lastly', 'question', 'now', 'let', 'let\'s',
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

// A client or colleague says what they want, without asking.
const REQUIREMENTS: RegExp[] = [
    /\b(we|i|they|users?|customers?|clients?|the (team|client|customer|business|users?))( also| still| really| just)* (need|needs|want|wants|require|requires|expect|expects|would like|'d like)\b/,
    /\b(we|i)'d (also |really )?like\b/,
    /\b(it|this|that|there|the \w+( \w+)?) (should|must|has to|needs to|shouldn't|must not)\b/,
    /\b(requirement|user story|acceptance criteria|ticket) (is|says|here)\b/,
    /\b(please|let's|make sure( that)?|you (need|have) to|i need you to) (\w+ )?(add|build|change|check|create|fix|include|make|move|remove|replace|rename|send|set|show|support|update|use|write|handle|test|deploy)\b/,
    /^(add|build|change|create|fix|include|move|remove|replace|rename|update|write|handle) (a|an|the|this|that|these|those|some|all|another)\b/,
];
// The same words about the meeting itself.
const NOT_A_TASK = /\b(wrap up|drop off|jump (off|to)|another (call|meeting)|a (minute|second|moment|break)|be right back|move on|get started|reschedule|hear me|on mute|unmute|speak up|say (hi|thanks)|need to (go|leave|run|think)|thank|congratulat)/;

/** "We need an export button here." Only the last sentences count, as with questions. */
export function isRequirement(turnText: string): boolean {
    return splitSentences(turnText).slice(-3).some(sentence => {
        const said = stripLeadingFillers(sentence).join(' ');
        return said.split(' ').length >= 4 && !NOT_A_TASK.test(said) && REQUIREMENTS.some(r => r.test(said));
    });
}

const POINTING = /\b(this|these|here|see|look(ing|s)?|show(ing|s|n)?|screen|page|line \d+|button|you('re| are) doing)\b/;

/** Whether the words only make sense together with what is on the screen. */
export const pointsAtScreen = (text: string): boolean => POINTING.test(text.toLowerCase());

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

/** The question itself, without an intro sentence before it (for repeat checks). */
export function questionPart(text: string): string {
    const tail = splitSentences(text).slice(-2);
    const qs = tail.filter(isQuestionSentence);
    return (qs.length ? qs : tail.slice(-1)).join(' ');
}

export const REPEAT_THRESHOLD = 0.6;

export function isRepeatOf(question: string, previous: string): boolean {
    return questionSimilarity(question, previous) >= REPEAT_THRESHOLD;
}

// --- Question type, shown next to the question and used to steer the answer ---------

export type QuestionType = 'About you' | 'Behavioral' | 'Situational' | 'Coding' | 'System design' | 'Experience' | 'Technical' | 'General';

const TYPE_RULES: [QuestionType, RegExp][] = [
    ['About you', /\b(tell me about yourself|introduce yourself|walk me through your (resume|background|career)|why (do you want|this (company|role|job)|should we hire|are you (leaving|looking)|did you leave)|your (strengths?|weakness(es)?|greatest)|where do you see yourself|salary|compensation|notice period|relocat\w*|visa|sponsorship|when can you start|questions for (me|us))\b/],
    ['Behavioral', /\b(tell me about a time|a time (when|you)|describe a (situation|time)|give (me|us) an example|conflict|disagree\w*|challeng\w*|fail\w*|mistake|proud|difficult|stress\w*|pressure|tight deadline|went wrong|handled? (a|an) (difficult|tough))\b/],
    ['Situational', /\b(what would you do|how would you (handle|deal|approach|respond)|what if|suppose|imagine|hypothetical\w*|if you (were|had|found|noticed))\b/],
    ['Coding', /\b(write (a|an|the|some)? ?(function|code|query|program|script|class|method)|implement|code (it|this|that)|algorithm|time complexity|space complexity|big o|leetcode|linked list|binary (tree|search)|array|hash ?map|recursion|dynamic programming|sql query|output of|debug this|fix this (code|bug))\b/],
    ['System design', /\b(design (a|an|the)|system design|architect\w*|scal(e|ing|able)|high[- ]level design|microservices?|load balanc\w*|throughput|latency budget)\b/],
    ['Experience', /\b(your (experience|projects?|role|work) (with|on|at|in)|have you (ever )?(worked|used|built|led|deployed)|in your (last|current|previous) (role|job|company|team)|what did you (build|do|work on))\b/],
    ['Technical', /\b(explain|what is (a|an|the)|what are (the )?(differences?|benefits|advantages|types|ways|main)|what's the difference|difference between|how does|how do (you|we) (implement|handle|test|deploy|scale|optimi[sz]e|secure|debug|monitor)|why (is|does|would)|when (would|should) you use|pros and cons|trade-?offs?)\b/],
];

/** Rough type of an interview question, from its wording. */
export function classifyQuestion(question: string): QuestionType {
    const q = question.toLowerCase();
    for (const [type, re] of TYPE_RULES) {
        if (re.test(q)) return type;
    }
    return 'General';
}
