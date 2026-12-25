// Turns the heard conversation into text for the AI. Pure code, unit tested.

export type Speaker = 'them' | 'me' | 'eagle';

export interface Turn {
    speaker: Speaker;
    text: string;
    /** When it was said, in ms. */
    at: number;
}

const LABELS: Record<Speaker, string> = { them: 'Them', me: 'Me', eagle: 'Eagle' };
const MAX_TURNS = 12;

// These are never words, so they can go anywhere.
const SOUND = /^(uh+|uhm+|umm+|hm+|erm+)$/i;
// These are words in some languages ("um" in Portuguese, "er" in German), so they only
// go when a pause follows or nothing else was said.
const MAYBE_SOUND = /^(um|er)$/i;
const NUMBER = /\d|^(zero|one|two|three|four|five|six|seven|eight|nine|ten|double|triple)$/i;

const bare = (word: string) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Remove hesitation sounds and stutter. Everything else stays as it was said. */
export function cleanSpeech(text: string): string {
    const heard = text.trim().split(/\s+/).filter(Boolean);
    const onlySounds = heard.every(w => !bare(w) || SOUND.test(bare(w)) || MAYBE_SOUND.test(bare(w)));
    if (onlySounds) return '';

    const kept: string[] = [];
    for (const word of heard) {
        const core = bare(word);
        if (SOUND.test(core) || (MAYBE_SOUND.test(core) && /[,.…-]$/.test(word))) continue;
        const before = kept[kept.length - 1];
        // "you you" or "I, I" is stutter; "5 5 7" is a number being read out.
        const stutter = before !== undefined && /^[\p{L}']+,?$/u.test(before) && !NUMBER.test(core)
            && core !== '' && bare(before).toLowerCase() === core.toLowerCase();
        if (stutter) kept[kept.length - 1] = word;
        else kept.push(word);
    }
    return kept.join(' ');
}

/** Oldest first, one line per turn. Long talks keep the newest turns, with room for the other side. */
export function conversationText(turns: Turn[], maxTurns: number = MAX_TURNS): string {
    const said = turns
        .map(t => ({ ...t, text: cleanSpeech(t.text) }))
        .filter(t => t.text)
        .sort((a, b) => a.at - b.at);

    const theirs = said.filter(t => t.speaker === 'them');
    const others = said.filter(t => t.speaker !== 'them');
    const reserved = Math.min(theirs.length, Math.ceil(maxTurns / 2));
    const otherCount = Math.min(others.length, maxTurns - reserved);
    const picked = new Set([
        ...theirs.slice(-(maxTurns - otherCount)),
        ...(otherCount ? others.slice(-otherCount) : []),
    ]);
    return said.filter(t => picked.has(t)).map(t => `${LABELS[t.speaker]}: ${t.text}`).join('\n');
}
