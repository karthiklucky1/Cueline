import { asText, dayName, withoutMarks, type Tab } from './meetingText';
import type { Meeting } from '../../electron/storage/MeetingStore';

const EDGE = 18;     // mm
const LINE = 5;      // mm, for 10 pt text
const PARTS: [Tab, string][] = [['notes', 'Notes'], ['answers', "Eagle's answers"], ['transcript', 'Transcript']];

/** Saves a meeting as an A4 PDF. jsPDF is big, so it is loaded only when someone exports. */
export async function exportPdf(meeting: Meeting) {
    const { default: Pdf } = await import('jspdf');
    const pdf = new Pdf({ format: 'a4' });
    const width = pdf.internal.pageSize.getWidth() - 2 * EDGE;
    const bottom = pdf.internal.pageSize.getHeight() - EDGE;
    let y = EDGE;

    const write = (text: string, size: number, weight: 'normal' | 'bold') => {
        pdf.setFont('helvetica', weight).setFontSize(size);
        const step = LINE * size / 10;
        // Line by line, so a long answer runs on to the next page
        for (const line of pdf.splitTextToSize(text, width) as string[]) {
            if (y > bottom) { pdf.addPage(); y = EDGE; pdf.setFont('helvetica', weight).setFontSize(size); }
            pdf.text(line, EDGE, y);
            y += step;
        }
    };

    write(meeting.title, 18, 'bold');
    write(`${dayName(meeting.date)}, ${meeting.duration} min`, 10, 'normal');
    for (const [tab, heading] of PARTS) {
        const text = withoutMarks(asText(meeting, tab));
        if (!text) continue;
        y += LINE;
        write(heading, 13, 'bold');
        write(text, 10, 'normal');
    }
    pdf.save(`${meeting.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'meeting'}.pdf`);
}
