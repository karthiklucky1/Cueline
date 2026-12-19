import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeResume, summarizeJD, findTechnologies } from '../electron/profile/profileText';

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
  assert.equal(r.experienceCount, 3);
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
