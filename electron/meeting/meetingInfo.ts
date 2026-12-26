// The few things the user types before a work meeting. Pure code, unit tested.

import type { MeetingInfo } from '../storage/settings';

const MAX = { title: 120, topic: 300, points: 2000 } as const;
/** Long enough to fill it in the evening before. */
const KEEP_MS = 36 * 3_600_000;

export function toMeetingInfo(value: unknown): MeetingInfo {
    const typed = (value ?? {}) as Record<string, unknown>;
    const field = (name: keyof typeof MAX) => String(typed[name] ?? '').trim().slice(0, MAX[name]);
    return { title: field('title'), topic: field('topic'), points: field('points') };
}

/** The saved fields, or empty ones when they are about an older meeting. */
export function currentInfo(saved: (MeetingInfo & { at: string }) | undefined, now: number): MeetingInfo {
    return toMeetingInfo(saved && now - Date.parse(saved.at) < KEEP_MS ? saved : null);
}

/** For the AI, or '' when nothing was typed. */
export function infoText({ title, topic, points }: MeetingInfo): string {
    const lines = [title && `Meeting: ${title}`, topic && `Topic: ${topic}`, points && `What the user wants to say or not forget:\n${points}`].filter(Boolean);
    return lines.length ? `TODAY'S MEETING (written by the user):\n${lines.join('\n')}` : '';
}
