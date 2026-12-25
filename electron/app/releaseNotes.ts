// Turns the text of a GitHub release into short lists for the update notice. Unit tested.

export interface NotesSection { title: string; items: string[] }

export function releaseNotes(body: string): NotesSection[] {
    const sections: NotesSection[] = [];
    let title = 'New';
    for (const line of body.split(/\r?\n/)) {
        const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line)?.[1];
        const item = /^\s*[-*+]\s+(.+)$/.exec(line)?.[1];
        if (heading) title = plain(heading);
        if (!item) continue;
        const open = sections[sections.length - 1];
        if (open?.title === title) open.items.push(plain(item));
        else sections.push({ title, items: [plain(item)] });
    }
    return sections;
}

const plain = (markdown: string) => markdown.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*{1,3}|`)(\S(?:.*?\S)?)\1/g, '$2').trim();
