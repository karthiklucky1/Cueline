// Small, offline summaries of a resume or job description for the Profile screen.
// Pure functions (no Electron), so they're unit tested.

export interface ResumeSummary {
    name?: string;
    email?: string;
    role?: string;
    skills: string[];
    experienceCount: number;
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

const DATE_RANGE = /\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:(?:19|20)\d{2}|present|current|now)\b/i;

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
        experienceCount: ls.filter(l => DATE_RANGE.test(l)).length,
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
