// Dates, durations and plain text for saved meetings. No React here, so tests can use it.
import type { Meeting, MeetingUse } from '../../electron/storage/MeetingStore';

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function dayName(iso: string, now = new Date()): string {
    const day = new Date(iso);
    if (Number.isNaN(day.getTime())) return 'Earlier';
    // Rounded, because a day with a clock change is 23 or 25 hours long
    const ago = Math.round((midnight(now) - midnight(day)) / 86_400_000);
    if (ago === 0) return 'Today';
    if (ago === 1) return 'Yesterday';
    const sameYear = day.getFullYear() === now.getFullYear();
    return day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function byDay<T extends { date: string }>(meetings: T[], now = new Date()): { day: string; meetings: T[] }[] {
    const days: { day: string; meetings: T[] }[] = [];
    for (const m of [...meetings].sort((a, b) => b.date.localeCompare(a.date))) {
        const day = dayName(m.date, now);
        const last = days[days.length - 1];
        if (last?.day === day) last.meetings.push(m);
        else days.push({ day, meetings: [m] });
    }
    return days;
}

export const clock = (when: string | number) => new Date(when).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The calendar event that is about to start, or started in the last five minutes. */
export function nextEvent<T extends { startTime: string }>(events: T[], now = Date.now()): T | undefined {
    return events
        .filter(e => { const minutes = (Date.parse(e.startTime) - now) / 60_000; return minutes > -5 && minutes < 60; })
        .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))[0];
}

/** "Today, 3:00 PM", or nothing when the interview began over 15 minutes ago. */
export function interviewText(at: string | null, now = new Date()): string {
    const time = new Date(at ?? '');
    if (!(time.getTime() > now.getTime() - 15 * 60_000)) return '';
    const days = Math.round((midnight(time) - midnight(now)) / 86_400_000);
    const day = days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : time.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    return `${day}, ${clock(time.getTime())}`;
}

/** What a date and time field needs: local time without seconds. */
export function forTimeField(time: Date): string {
    return new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function whoSaid(speaker: string): string {
    if (speaker === 'user') return 'Me';
    return speaker === 'assistant' ? 'Eagle' : 'Them';
}

/** What people said, without the answers Eagle suggested. */
export function spoken(meeting: Meeting) {
    return (meeting.transcript ?? []).filter(l => !['assistant', 'ai', 'model', 'system'].includes(String(l.speaker).toLowerCase()));
}

export function answerOf(use: MeetingUse): string {
    if (Array.isArray(use.answer)) return use.answer.join('\n');
    return use.answer || (use.items ?? []).map(i => `- ${i}`).join('\n');
}

export type Tab = 'notes' | 'transcript' | 'answers';

/** One tab of a meeting as plain text, for copying and for the PDF. */
export function asText(meeting: Meeting, tab: Tab): string {
    if (tab === 'transcript') return spoken(meeting).map(l => `${clock(l.timestamp)}  ${whoSaid(l.speaker)}: ${l.text}`).join('\n');
    if (tab === 'answers') {
        return (meeting.usage ?? []).map(u => [u.question && `Q: ${u.question}`, answerOf(u) && `A: ${answerOf(u)}`].filter(Boolean).join('\n')).filter(Boolean).join('\n\n');
    }
    const notes = meeting.detailedSummary;
    const list = (title: string, items?: string[]) => (items?.length ? `${title}\n${items.map(i => `- ${i}`).join('\n')}` : '');
    return [
        notes?.overview || meeting.summary,
        list(notes?.keyPointsTitle || 'Key points', notes?.keyPoints),
        list(notes?.actionItemsTitle || 'Action items', notes?.actionItems),
    ].filter(Boolean).join('\n\n');
}

/** Without the marks for bold text and code blocks, which a PDF would print as they are. */
export function withoutMarks(text: string): string {
    return text.split(/^```.*\n?/m).map((part, i) => (i % 2 ? part : part.replace(/\*\*(.+?)\*\*/g, '$1'))).join('');
}

export function findMeetings<T extends { title: string; summary?: string }>(meetings: T[], words: string): T[] {
    const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
    if (!wanted.length) return [];
    return meetings.filter(m => {
        const text = `${m.title} ${m.summary ?? ''}`.toLowerCase();
        return wanted.every(w => text.includes(w));
    });
}
