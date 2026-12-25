// Reads the notes the AI wrote about a finished meeting. Saved meetings depend on these names.

export interface MeetingNotes {
    overview?: string;
    keyPoints: string[];
    actionItems: string[];
}

const lines = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '').map(v => v.trim()) : [];

/** The JSON object in the reply, even with text or a code block around it. Null when there is none. */
export function parseMeetingNotes(reply: string): MeetingNotes | null {
    try {
        const found = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1));
        return {
            ...(typeof found.overview === 'string' && found.overview.trim() ? { overview: found.overview.trim() } : {}),
            keyPoints: lines(found.keyPoints),
            actionItems: lines(found.actionItems),
        };
    } catch {
        return null;
    }
}

/** One clean line for the meeting list, or null. */
export function cleanTitle(reply: string): string | null {
    const line = reply.split('\n').map(l => l.replace(/["*#“”]/g, '').trim()).find(Boolean);
    return line ? line.replace(/\.$/, '').slice(0, 80) : null;
}
