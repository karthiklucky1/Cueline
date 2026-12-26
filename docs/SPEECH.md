# Speech to text

Turns the sound of the call into text. There are two listeners, one for the
other side and one for your microphone. The code is in `electron/speech` and is our own.

| File | Job |
| --- | --- |
| `index.ts` | Picks the service from Settings (`createSpeech`) and tests a key (`testSpeechKey`). |
| `Listener.ts` | Shared by all: sample rate, language, noticing pauses. |
| `LiveListener.ts` | Keeps a WebSocket open: buffering, reconnecting, error messages. |
| `liveServices.ts` | What to send to Deepgram, Soniox, ElevenLabs and OpenAI, and how to read their answers. |
| `UploadListener.ts` | Uploads one sentence at a time. |
| `uploadServices.ts` | Groq, Azure, IBM Watson, and OpenAI as a backup. |
| `GoogleListener.ts` | Google Cloud, one request per stretch of talking. |
| `sound.ts` | Changing the sample rate, WAV files, silence checks. |

## Services

| Service | How | Model |
| --- | --- | --- |
| Deepgram | live | `nova-3` |
| Soniox | live | `stt-rt-v6` |
| ElevenLabs | live | `scribe_v2_realtime` |
| OpenAI | live, uploads if live is refused | `gpt-live-transcribe`, `gpt-transcribe` |
| Google | live | `latest_long` |
| Groq | uploads | `whisper-large-v3-turbo` or `whisper-large-v3` |
| Azure | uploads | set by Azure |
| IBM Watson | uploads | by language; no Russian or Turkish |

Without a key for the chosen service, Google is used.

## How it behaves

- **Pauses.** The audio module says when a speaker stops. Eagle then asks the service for final
  text at once. For your mic it waits 0.4 s first, in case you were only taking a breath.
- **Lost connection.** It reconnects after 1, 2, 4 and then up to 30 seconds. Up to 30 seconds of
  speech is kept and sent afterwards. Live text that had no final version is kept as final.
  After three failures in a row a message appears in the overlay.
- **Refused key or no credit.** It stops and says so. It doesn't keep trying.
- **Names and tools** from your resume and job description are sent to Deepgram, Soniox and
  OpenAI to spell them right (English only). If a service refuses them, Eagle connects without them.
  ElevenLabs doesn't get them.
- **Sample rate.** All sound is converted to 16 kHz (24 kHz for OpenAI), so a device change
  needs no new connection.
- **Uploads** go one by one, so sentences stay in order. Near-silence is not sent. Talk without a
  pause is cut every 15 seconds.

## What changed from before

- OpenAI's live mode works on its current interface. The old code used one OpenAI has shut down,
  so it always fell back to slower uploads.
- ElevenLabs gives final text at each pause. Before, it could take about half a minute.
- Google restarts its request at each pause, well before its 5 minute limit.

## Not tested yet

The tests use fake services. Nobody has yet run this with real API keys or a real call.
Try each service you use once: Settings, then Test, then a short practice call.

To add a live service, write one function in `liveServices.ts` and add it to `LIVE` in `index.ts`.

## Hearing names right

Deepgram, Soniox and OpenAI get up to 40 names from the resume and job description as hints
(`electron/profile/speechTerms.ts`), such as employers and products. Your microphone keeps sending through
pauses of up to 0.7 seconds, because words that arrive in cut-up pieces are often misheard.

Deepgram's `smart_format` is off. It rewrites dates and guesses the missing part: "January 2025" was written as
01/20/2015. Years may now come as words ("twenty twenty five"), which the AI reads fine.

## Reading an answer aloud

People often read Eagle's answer aloud. When a finished line from your microphone clearly follows one of the last three
answers, `electron/session/readAloud.ts` puts right a word that only sounds like the one in the answer, such as
"API hookups" for "API lookups". At least 60% of the line has to match. Numbers, months and "not" are never changed, and
a word that doesn't sound alike stays as heard, so "appeals to Bing" is not repaired.
