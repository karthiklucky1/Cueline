// Small, offline summaries of a resume or job description for the Profile screen.
// Pure functions (no Electron), so they're unit tested.

export interface ResumeSummary {
    name?: string;
    email?: string;
    role?: string;
    skills: string[];
    /** Years of work, from the job dates (or a total the resume states). */
    experienceYears: number;
    projectCount: number;
}

export interface JDSummary {
    title: string;
    level: 'junior' | 'mid' | 'senior' | 'lead';
    technologies: string[];
}

const TECH = [
    'Python', 'Java', 'JavaScript', 'TypeScript', 'Go', 'Rust', 'C++', 'C#', 'Kotlin', 'Swift', 'Scala', 'R', 'SQL',
    'React', 'Next.js', 'Node.js', 'Angular', 'Vue', 'Spring', 'Spring Boot', 'Django', 'Flask', 'FastAPI', 'Electron',
    'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'Linux', 'Git', 'CI/CD', 'Jenkins', 'GitHub Actions',
    'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Kafka', 'Spark', 'Airflow', 'Snowflake', 'Databricks', 'Elasticsearch',
    'PyTorch', 'TensorFlow', 'scikit-learn', 'Pandas', 'NumPy', 'Hugging Face', 'LangChain', 'LlamaIndex', 'FAISS',
    'LLM', 'RAG', 'NLP', 'Computer Vision', 'Transformers', 'MLOps', 'OpenAI', 'Machine Learning', 'Deep Learning',
    'REST', 'GraphQL', 'Microservices', 'Tableau', 'Power BI', 'Excel',
];

function escapeRe(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findTechnologies(text: string): string[] {
    const found: string[] = [];
    for (const t of TECH) {
        const re = new RegExp(`(^|[^A-Za-z0-9+#])${escapeRe(t)}(?![A-Za-z0-9+#])`, t.length <= 2 ? '' : 'i');
        if (re.test(text)) found.push(t);
    }
    return found;
}

function lines(text: string): string[] {
    return text.split('\n').map(l => l.trim()).filter(Boolean);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE = String.raw`(?:(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+|(0?[1-9]|1[0-2])\/))?((?:19|20)\d{2})`;
const DATE_RANGE = new RegExp(String.raw`(?<![\d/])${DATE}\s*(?:-|–|—|to|until)\s*(?:${DATE}|(present|current|now|today))(?!\d)`, 'gi');

const WORK_HEADING = /^(?:(?:work|professional|employment|relevant|industry)\s+)?(?:experience|employment|history|work history|career history)(?:\s+history)?\s*:?$/i;
const OTHER_HEADING = /^(?:(?:personal|academic|key|selected|technical|core|professional)\s+)?(?:education|projects?|certifications?|certificates|skills|awards|publications|volunteering|volunteer experience|summary|profile|objective|interests|languages|coursework|background)(?:\s+(?:and|&)\s+\w+)?\s*:?$/i;
const EDUCATION_LINE = /\b(university|college|school|institute of technology|bachelor|master'?s|b\.?tech|m\.?tech|b\.?sc|m\.?sc|ph\.?d|gpa)\b/i;

/** Month number counted from year 0. A year on its own counts from January. */
function monthIndex(year: string, name?: string, num?: string): number {
    const m = name ? MONTHS.indexOf(name.slice(0, 3).toLowerCase()) : num ? Number(num) - 1 : 0;
    return Number(year) * 12 + m;
}

/**
 * Whole years of work. Overlapping jobs count once, gaps don't count, and dates of
 * education and projects are left out. If the resume states a higher total ("5+ years
 * of experience"), that number is used.
 */
export function experienceYears(text: string, now: Date = new Date()): number {
    const ls = lines(text);
    const hasWorkHeading = ls.some(l => WORK_HEADING.test(l));
    const nowIndex = now.getFullYear() * 12 + now.getMonth();
    const jobs: Array<[number, number]> = [];
    let inWork = !hasWorkHeading;
    for (const l of ls) {
        if (WORK_HEADING.test(l)) { inWork = true; continue; }
        if (OTHER_HEADING.test(l)) { inWork = false; continue; }
        if (!inWork || EDUCATION_LINE.test(l)) continue;
        for (const m of l.matchAll(DATE_RANGE)) {
            const start = monthIndex(m[3], m[1], m[2]);
            // "Jan 2021 - Mar 2022" includes March. A bare end year counts up to its January.
            const end = m[7] ? nowIndex + 1 : monthIndex(m[6], m[4], m[5]) + (m[4] || m[5] ? 1 : 0);
            if (start < end) jobs.push([start, Math.min(end, nowIndex + 1)]);
        }
    }
    jobs.sort((a, b) => a[0] - b[0]);
    let months = 0;
    let covered = 0;
    for (const [start, end] of jobs) {
        months += Math.max(0, end - Math.max(start, covered));
        covered = Math.max(covered, end);
    }
    const stated = [...text.matchAll(/\b(\d{1,2})\+?\s*(?:years|yrs)\b[^.\n]{0,30}\bexperience\b/gi)].map(m => Number(m[1]));
    return Math.max(Math.floor(months / 12), ...stated, 0);
}

export function summarizeResume(text: string): ResumeSummary {
    const ls = lines(text);
    const email = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0];
    const first = ls.find(l => /^[A-Za-z][A-Za-z .'-]{1,40}$/.test(l) && l.split(/\s+/).length <= 5);
    const roleLine = ls.slice(0, 6).find(l => /(engineer|developer|scientist|analyst|manager|designer|architect|consultant|intern|lead)/i.test(l));
    const role = roleLine?.split('|').map(s => s.trim()).find(s => /(engineer|developer|scientist|analyst|manager|designer|architect|consultant|intern|lead)/i.test(s));

    let projectCount = 0;
    let inProjects = false;
    for (const l of ls) {
        if (/^(projects?|personal projects|academic projects)\s*:?$/i.test(l)) { inProjects = true; continue; }
        if (inProjects && /^[A-Z][A-Z &/]{3,}$/.test(l)) inProjects = false; // next ALL-CAPS heading
        if (inProjects && /^[•\-*]?\s*[A-Z][\w .+#/-]{1,60}[:|–—-]/.test(l)) projectCount++;
    }

    return {
        name: first,
        email,
        role,
        skills: findTechnologies(text),
        experienceYears: experienceYears(text),
        projectCount,
    };
}

export function summarizeJD(text: string): JDSummary {
    const ls = lines(text);
    const title = (ls.find(l => /(engineer|developer|scientist|analyst|manager|designer|architect|consultant|intern|lead|specialist)/i.test(l) && l.length <= 80) ?? ls[0] ?? 'Job description').replace(/^(job title|title|role|position)\s*:\s*/i, '');
    const lower = text.toLowerCase();
    const level: JDSummary['level'] =
        /\b(staff|principal|lead|head of|manager)\b/.test(title.toLowerCase()) ? 'lead'
            : /\b(senior|sr\.?)\b/.test(title.toLowerCase()) || /\b([5-9]|1\d)\+?\s*years\b/.test(lower) ? 'senior'
                : /\b(junior|jr\.?|entry|graduate|intern|new grad)\b/.test(lower) ? 'junior'
                    : 'mid';
    return { title, level, technologies: findTechnologies(text) };
}
