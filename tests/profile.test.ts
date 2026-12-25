import { test } from 'node:test';
import assert from 'node:assert/strict';
import { experienceYears, summarizeResume, summarizeJD, findTechnologies } from '../electron/profile/profileText';
import { speechTerms } from '../electron/profile/speechTerms';

const RESUME = `Karthik Example
karthik@example.com | AI/ML Engineer | Florence
EXPERIENCE
Home Depot  Jan 2023 - Present
Built FastAPI services in Python on AWS with Docker
NTT DATA  2021 - 2022
Data pipelines with Spark and SQL
PROJECTS
Volta: runtime hallucination verification with FAISS
MiniGPT - GPT-style transformer trained from scratch in PyTorch
EDUCATION
University of Cincinnati 2024 - 2026`;

test('resume summary', () => {
  const r = summarizeResume(RESUME);
  assert.equal(r.name, 'Karthik Example');
  assert.equal(r.email, 'karthik@example.com');
  assert.equal(r.role, 'AI/ML Engineer');
  assert.equal(r.projectCount, 2);
  for (const t of ['Python', 'FastAPI', 'AWS', 'Docker', 'Spark', 'SQL', 'FAISS', 'PyTorch']) assert.ok(r.skills.includes(t), t);
  assert.ok(!r.skills.includes('R'), 'single letters only match as whole words');
});

test('job description summary', () => {
  const j = summarizeJD('Senior Machine Learning Engineer\nAcme is hiring. 5+ years with Python, Kubernetes and LLM systems.');
  assert.equal(j.title, 'Senior Machine Learning Engineer');
  assert.equal(j.level, 'senior');
  assert.deepEqual(j.technologies.filter(t => ['Python', 'Kubernetes', 'LLM'].includes(t)).sort(), ['Kubernetes', 'LLM', 'Python']);
  assert.equal(summarizeJD('Junior Data Analyst\nEntry level role').level, 'junior');
});

test('C++ and Go are matched carefully', () => {
  assert.ok(findTechnologies('Wrote C++ and Go services').includes('C++'));
  assert.ok(findTechnologies('Wrote C++ and Go services').includes('Go'));
  assert.ok(!findTechnologies('Good to go with Google').includes('Go'));
});

const NOW = new Date(2026, 11, 25);

test('years of work come from the job dates, not the number of jobs', () => {
  // Two jobs, five years: this used to show 2
  assert.equal(experienceYears('EXPERIENCE\nAcme  Jan 2024 - Present\nBeta  Dec 2021 - Dec 2023\nEDUCATION\nMSc 2014 - 2020', NOW), 5);
  assert.equal(experienceYears(RESUME, NOW), 5, 'education is left out');
});

test('overlapping jobs count once and gaps do not count', () => {
  assert.equal(experienceYears('Experience\nA 01/2020 - 12/2021\nB 01/2021 - 12/2022', NOW), 3);
  assert.equal(experienceYears('Experience\nA Jan 2015 to Dec 2015\nB Jan 2020 – Dec 2020', NOW), 2);
});

test('years: stated totals, no headings, no dates', () => {
  assert.equal(experienceYears('Engineer with 7+ years of experience\nExperience\nA 2022 - 2024', NOW), 7);
  assert.equal(experienceYears('Acme 2020 - 2024\nUniversity of X 2014 - 2018', NOW), 4);
  assert.equal(experienceYears('No dates here', NOW), 0);
});

test('speech hints: employers and products, without months, headings, verbs and contact lines', () => {
  const terms = speechTerms(`Sam Doe
sam@Example.com | LinkedIn.com/in/Sam
WORK EXPERIENCE
Genesys Cloud Consultant, Cardinal Health   January 2024 - Present
- Built IVR flows in Genesys Cloud and moved callers from Avaya.
- Improved reports with Amazon Lex, Python and Polly.
Accenture
- Worked at Accenture with GitLab CI/CD.`);
  for (const name of ['Python', 'Genesys Cloud', 'Cardinal Health', 'Avaya', 'Amazon Lex', 'Polly', 'Accenture']) assert.ok(terms.includes(name), `${name} in ${terms.join(', ')}`);
  for (const other of ['Built', 'Improved', 'Worked', 'January', 'Present', 'WORK EXPERIENCE', 'Example']) assert.ok(!terms.some(t => t.split(' ').includes(other)), `${other} in ${terms.join(', ')}`);
  assert.deepEqual(speechTerms(''), []);
  assert.ok(speechTerms(Array.from({ length: 90 }, (_, i) => `we use Tool${i} daily`).join('\n')).length <= 40);
});
