import { Documents } from './Documents';

/** What the work agent knows, besides the few words about the next meeting on the home screen. */
export function WorkPage() {
    return <>
        <p className="mb-6 text-xs">For client calls, sales, presentations and other meetings at work. Your resume and job description are not used there.</p>
        <Documents agent="work" />
    </>;
}
