# Resume and job description

Code: `electron/profile`. Tests: `tests/profile.test.ts`. Everything stays on this computer.

## Years of work

The profile screen shows years of work, and answers use the same number.

- It adds up the job dates in the resume. Overlapping jobs count once and gaps don't count.
- Education and project dates are left out.
- If the resume states a higher total, such as "7+ years of experience", that number is used.
- Dates it understands: `Jan 2023 - Present`, `01/2020 - 12/2021`, `2021 - 2022`.
- A year without a month counts from January, so `2021 - 2022` is one year. Add months for an exact number.
