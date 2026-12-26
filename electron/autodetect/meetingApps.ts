// Recognises a meeting by the title of its window. Pure code, unit tested.

const APPS: [name: string, title: RegExp][] = [
    ['Microsoft Teams', /\bMicrosoft Teams\b|^Teams$/],
    // Zoom puts its chat in a window of its own when it is popped out
    ['Zoom', /^Zoom( (Meeting|Webinar|Workplace)\b.*)?$|^(Meeting|Webinar) Chat$|\bLaunch Meeting - Zoom\b/],
    ['Google Meet', /^Meet\s*[-–—:]\s|\bGoogle Meet\b/],
    ['Webex', /\bWebex\b/],
    ['Slack', /\bHuddle\b.*\bSlack\b|^Slack\s*[|-].*\bHuddle\b/],
];
/** A web page about an app, not a meeting in it. */
const ABOUT = /\b(download|pricing|help cent(er|re)|support|tutorial|how to|google search|search results)\b/i;

/** The meeting app this window belongs to, or null. */
export function meetingApp(title: string): string | null {
    const text = title.trim();
    if (!text || ABOUT.test(text)) return null;
    return APPS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}
