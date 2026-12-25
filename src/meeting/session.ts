// What the meeting window shows, as plain data: the conversation, and one card for each
// question with the answers to it. No React and no Electron, so all of it can be tested.
import { classifyQuestion, isLikelyQuestion, lastSentences, questionSimilarity } from '../../electron/autodetect/questionDetector';

export interface ConversationLine {
    id: string;
    speaker: 'them' | 'you';
    /** Finalized words so far in this turn. */
    committed: string;
    /** committed + the words still being recognised. */
    text: string;
    final: boolean;
    at: number;
    qtype?: string;
}

/** answer: the main answer. chat: a reply to typed or spoken words. Others change or add to an answer. */
export type Kind = 'answer' | 'chat' | 'shorten' | 'recap' | 'questions' | 'problem' | (string & {});

export interface Part { kind: Kind; text: string; writing: boolean }

export interface Card {
    id: number;
    label: string;
    question: string;
    picture?: string;
    parts: Part[];
}

export interface Session {
    cards: Card[];
    /** Id of the card on screen. Null follows the newest one. */
    pinned: number | null;
    /** The card on screen is there because its question came up again. */
    again: boolean;
    nextId: number;
}

export type Event =
    | { type: 'asked'; label: string; question: string; picture?: string }
    | { type: 'piece'; kind: Kind; text: string }
    | { type: 'finished'; kind: Kind; text?: string }
    | { type: 'problem'; text: string }
    | { type: 'repeated'; question: string }
    | { type: 'show'; index: number }
    | { type: 'clear' };

export const EMPTY: Session = { cards: [], pinned: null, again: false, nextId: 1 };

const last = <T>(list: T[]): T | undefined => list[list.length - 1];
const settled = (card: Card): Card => ({ ...card, parts: card.parts.map(p => (p.writing ? { ...p, writing: false } : p)) });

function addCard(s: Session, card: Omit<Card, 'id'>): Session {
    return { ...s, cards: [...s.cards.map(settled), { ...card, id: s.nextId }], nextId: s.nextId + 1, pinned: null, again: false };
}

function changeLast(s: Session, parts: Part[]): Session {
    const card = last(s.cards)!;
    return { ...s, cards: [...s.cards.slice(0, -1), { ...card, parts }] };
}

/** Puts a part on the newest card. A second main answer gets a card of its own. */
function addPart(s: Session, part: Part): Session {
    const card = last(s.cards);
    const secondAnswer = part.kind === 'answer' && card?.parts.some(p => p.kind === 'answer');
    if (!card || secondAnswer) return addCard(s, { label: part.kind === 'answer' ? 'Answer' : '', question: '', parts: [part] });
    return changeLast(s, [...settled(card).parts, part]);
}

export function next(s: Session, e: Event): Session {
    const card = last(s.cards);
    const part = card && last(card.parts);
    switch (e.type) {
        case 'asked':
            return addCard(s, { label: e.label, question: e.question, picture: e.picture, parts: [] });
        case 'piece':
            if (part?.writing && part.kind === e.kind) return changeLast(s, [...card!.parts.slice(0, -1), { ...part, text: part.text + e.text }]);
            return addPart(s, { kind: e.kind, text: e.text, writing: true });
        case 'finished':
            // The whole text wins over the pieces, in case one got lost
            if (part?.writing && part.kind === e.kind) return changeLast(s, [...card!.parts.slice(0, -1), { ...part, text: e.text ?? part.text, writing: false }]);
            return e.text ? addPart(s, { kind: e.kind, text: e.text, writing: false }) : s;
        case 'problem':
            return addPart(s, { kind: 'problem', text: e.text, writing: false });
        case 'repeated': {
            const scored = s.cards.map(c => ({ id: c.id, score: c.question ? questionSimilarity(c.question, e.question) : 0 }));
            const best = scored.reduce((a, b) => (b.score > a.score ? b : a), { id: 0, score: 0 });
            return best.score ? { ...s, pinned: best.id, again: true } : s;
        }
        case 'show': {
            const target = s.cards[e.index];
            return target ? { ...s, pinned: target === card ? null : target.id, again: false } : s;
        }
        case 'clear':
            return { ...EMPTY, nextId: s.nextId };
    }
}

export function shown(s: Session): number {
    const at = s.cards.findIndex(c => c.id === s.pinned);
    return at >= 0 ? at : s.cards.length - 1;
}

export const wholeText = (card: Card) => card.parts.filter(p => p.kind !== 'problem').map(p => p.text).join('\n\n');

/** The last answers as text, so that "make it simpler" typed in the box makes sense to the AI. */
export function forContext(s: Session): string {
    return s.cards.slice(-10).flatMap(c => [c.question && `Question: ${c.question}`, wholeText(c) && `Eagle: ${wholeText(c)}`]).filter(Boolean).join('\n');
}

const SAME_TURN_MS = 6000;
const KEEP_LINES = 60;

/** Adds words from the speech service to the conversation. Unfinished words are replaced by the next ones. */
export function heard(lines: ConversationLine[], words: { speaker: string; text: string; final: boolean }, now: number): ConversationLine[] {
    const text = words.text.trim();
    if (!text) return lines;
    const speaker = words.speaker === 'interviewer' ? 'them' : 'you';
    // Words of "you" that were never confirmed were the other side coming out of the speakers
    const real = speaker === 'them' && words.final ? lines.filter(l => l.speaker === 'them' || l.committed) : lines;

    const open = last(real);
    const same = open?.speaker === speaker && now - open.at < SAME_TURN_MS;
    const line: ConversationLine = same ? { ...open! } : { id: `${speaker}-${now}`, speaker, committed: '', text: '', final: false, at: now };
    const all = `${line.committed} ${text}`.trim();
    line.text = all;
    line.final = words.final;
    line.at = now;
    if (words.final) {
        line.committed = all;
        if (speaker === 'them' && isLikelyQuestion(all)) line.qtype = classifyQuestion(lastSentences(all, 2));
    }
    return [...(same ? real.slice(0, -1) : real), line].slice(-KEEP_LINES);
}
