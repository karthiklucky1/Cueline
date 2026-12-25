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
