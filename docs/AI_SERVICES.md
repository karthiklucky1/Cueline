# AI services

Code: `electron/ai`. Everything that asks an AI for text goes through `AI.ts`.

| File | Job |
| --- | --- |
| `AI.ts` | Decides which service answers, and which one is next when it fails |
| `cloud.ts` | Talks to Gemini, OpenAI, Claude and Groq |
| `ollama.ts` | Models on this computer |
| `ownService.ts` | A service of your own, described by a curl command |
| `models.ts` | The models Eagle offers, and what replaces old ones |
| `modelList.ts` | Asks a service which models your key can use |
| `pictures.ts` | Makes screenshots small enough to send |

## Who answers

1. Groq, when "Fast answers" is on and there is no picture.
2. The model you picked.
3. The other cloud services you have a key for: OpenAI, Claude, Groq, Gemini.

- If you picked Ollama or your own service, step 3 is skipped. The conversation then goes nowhere else, unless you
  turned on "Fast answers", which sends it to Groq.
- When an answer breaks off halfway, Eagle shows the error and does not start again with another service.
- When your account doesn't have a model, Eagle uses the closest one it does have.

## The same prompt for every AI

Every service gets the same instructions, resume, documents and question. The wording is not tuned per AI. What differs
is how each one is set up:

| Service | Setting | Why |
| --- | --- | --- |
| Claude 5 | effort `low` | It always thinks first; low starts soonest |
| OpenAI, models that think | `reasoning_effort: low`, left out if the model refuses it | The default is `medium` |
| GPT Instant | nothing | It answers at once |
| Gemini 3, except Flash-Lite | thinking level `LOW` | The default is `medium` or `high` |
| Groq | low or no thinking | |
| Ollama | room for 16,384 tokens, or 32,768 | Its default is 4,096 on most computers, and it drops the resume without a word |
| Your own service | instructions always go along | With only `{{USER_MESSAGE}}` they used to be left out |

Interview answers also get a short reminder of length and tone at the very end, because smaller models forget the long
instructions. Only Claude also gets a length limit (16,000 tokens), far above any answer.

Claude, ChatGPT and Gemini also read the instructions and documents ahead of the meeting, see
[ANSWERS.md](ANSWERS.md#getting-ready-before-the-meeting).

Checked in code and in the services' documentation on 2026-12-26. The practice runs so far used one real key; the others have not been compared.
Smaller models (Flash-Lite, Haiku, Groq, Ollama) will probably follow tone and length less well.

## When a service retires a model

Change its name in `CLOUD` in `models.ts`, and add the old name to `REPLACED`, so saved choices move along.
The names were last checked on 2026-12-25.

## Your own service

Paste a curl command in Settings and write `{{TEXT}}` where the question goes. `{{SYSTEM_PROMPT}}`,
`{{USER_MESSAGE}}` and `{{IMAGE_BASE64}}` also work. If the answer isn't found, fill in where it is in the reply,
for example `choices[0].message.content`.

## Languages

`electron/config/languages.ts` lists the languages for speech and for answers. Telugu and Hindi are included.
Not every speech service knows every language; Eagle shows an error when one doesn't.

Tests: `tests/ai.test.ts` and `tests/aiErrors.test.ts`, with a fake service. No real key was used.
