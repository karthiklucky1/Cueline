// Turns Google Calendar's answer into the meetings Eagle shows. Pure functions, so they're tested.

export interface CalendarEvent {
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    link?: string;
    source: 'google';
    attendees: { email: string; name: string }[];
}

const SHORTEST_MS = 5 * 60_000;
export const REMIND_BEFORE_MS = 2 * 60_000;

const MEETING_SITES = ['zoom.us', 'teams.microsoft.com', 'teams.live.com', 'meet.google.com', 'webex.com'];

/** The first link to a known meeting service in a text. */
export function meetingLink(text: string): string | undefined {
    for (const [link] of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
        try {
            const host = new URL(link).hostname.toLowerCase();
            if (MEETING_SITES.some(site => host === site || host.endsWith(`.${site}`))) return link;
        } catch { /* not a real link */ }
    }
    return undefined;
}

/** Leaves out all-day events and events shorter than five minutes. */
export function toEvents(items: any[]): CalendarEvent[] {
    return items.flatMap(item => {
        const startTime = item?.start?.dateTime;
        const endTime = item?.end?.dateTime;
        if (!startTime || !endTime || Date.parse(endTime) - Date.parse(startTime) < SHORTEST_MS) return [];
        return [{
            id: item.id,
            title: item.summary || '(No title)',
            startTime,
            endTime,
            link: item.hangoutLink || meetingLink(`${item.location ?? ''} ${item.description ?? ''}`),
            source: 'google' as const,
            attendees: (item.attendees ?? [])
                .filter((person: any) => person.email && !person.self && !person.resource)
                .map((person: any) => ({ email: person.email, name: person.displayName || person.email.split('@')[0] })),
        }];
    });
}

/** Events that still need a reminder, with the time to wait. */
export function reminders(events: CalendarEvent[], now: number): { event: CalendarEvent; waitMs: number }[] {
    return events
        .map(event => ({ event, waitMs: Date.parse(event.startTime) - REMIND_BEFORE_MS - now }))
        .filter(({ waitMs }) => waitMs > 0);
}
