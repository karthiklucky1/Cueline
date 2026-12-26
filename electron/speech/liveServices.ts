// How each live speech service is spoken to. One function per service, from its official API docs.

import type { LiveNews, LiveService } from './LiveListener';

const text = (value: string, isFinal: boolean, confidence?: number): LiveNews => ({ kind: 'text', text: value, isFinal, confidence });

/** https://developers.deepgram.com/reference/speech-to-text/listen-streaming */
export function deepgram(key: string): LiveService {
    return {
        name: 'Deepgram',
        rate: 16000,
        call({ language, terms }) {
            const query = new URLSearchParams({
                model: 'nova-3',
                language: language.iso639,
                encoding: 'linear16',
                sample_rate: '16000',
                channels: '1',
                punctuate: 'true', // not smart_format: it guesses at dates and made "January 2025" into 01/20/2015
                interim_results: 'true',
                endpointing: '400',
                utterance_end_ms: '1000',
                vad_events: 'true',
            });
            terms.forEach(term => query.append('keyterm', term));
            return {
                url: `wss://api.deepgram.com/v1/listen?${query}`,
                headers: { Authorization: `Token ${key}` },
                sound: pcm => pcm,
                pause: '{"type":"Finalize"}',
                keepAlive: { message: '{"type":"KeepAlive"}', everyMs: 4000 },
                goodbye: '{"type":"CloseStream"}',
                read(message) {
                    if (message.type !== 'Results') return [];
                    const best = message.channel?.alternatives?.[0];
                    return best?.transcript ? [text(best.transcript, !!message.is_final, best.confidence)] : [];
                },
            };
        },
    };
}

/** https://soniox.com/docs/stt/api-reference/websocket-api */
export function soniox(key: string): LiveService {
    return {
        name: 'Soniox',
        rate: 16000,
        call({ language, terms }) {
            let settled = '';
            return {
                url: 'wss://stt-rt.soniox.com/transcribe-websocket',
                headers: { Authorization: `Bearer ${key}` },
                hello: JSON.stringify({
                    model: 'stt-rt-v6',
                    audio_format: 'pcm_s16le',
                    sample_rate: 16000,
                    num_channels: 1,
                    language_hints: [language.iso639],
                    enable_endpoint_detection: true,
                    ...(terms.length ? { context: { terms } } : {}),
                }),
                sound: pcm => pcm,
                pause: '{"type":"finalize"}',
                keepAlive: { message: '{"type":"keepalive"}', everyMs: 8000 },
                goodbye: '',
                read(message) {
                    if (message.error_code) {
                        const code = Number(message.error_code);
                        const type = code === 401 || code === 402 || code === 403 ? 'stop' : code === 400 ? 'setup' : 'retry';
                        return [{ kind: 'problem', message: `${message.error_message ?? 'error'} (${code})`, type }];
                    }
                    const news: LiveNews[] = [];
                    let guess = '';
                    for (const token of message.tokens ?? []) {
                        if (token.text === '<end>' || token.text === '<fin>') {
                            if (settled.trim()) news.push(text(settled, true));
                            settled = '';
                            guess = '';
                        } else if (token.is_final) {
                            settled += token.text;
                        } else {
                            guess += token.text;
                        }
                    }
                    if ((settled + guess).trim()) news.push(text(settled + guess, false));
                    return news;
                },
            };
        },
    };
}

/** https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime */
export function elevenLabs(key: string): LiveService {
    const harmless = new Set(['commit_throttled', 'insufficient_audio_activity']);
    const hopeless = new Set(['auth_error', 'quota_exceeded', 'unaccepted_terms']);
    return {
        name: 'ElevenLabs',
        rate: 16000,
        call({ language }) {
            const query = new URLSearchParams({
                model_id: 'scribe_v2_realtime',
                audio_format: 'pcm_16000',
                commit_strategy: 'manual', // we tell it when the speaker paused
                language_code: language.iso639,
            });
            const chunk = (pcm: Buffer, commit: boolean) => JSON.stringify({
                message_type: 'input_audio_chunk',
                audio_base_64: pcm.toString('base64'),
                commit,
                sample_rate: 16000,
            });
            return {
                url: `wss://api.elevenlabs.io/v1/speech-to-text/realtime?${query}`,
                headers: { 'xi-api-key': key },
                chunkMs: 100,
                sound: pcm => chunk(pcm, false),
                pause: chunk(Buffer.alloc(3200), true), // 0.1 s of silence closes the sentence
                read(message) {
                    const type = String(message.message_type ?? '');
                    if (type === 'partial_transcript') return message.text ? [text(message.text, false)] : [];
                    if (type === 'committed_transcript') return message.text ? [text(message.text, true)] : [];
                    if (!message.error || harmless.has(type)) return [];
                    return [{
                        kind: 'problem',
                        message: String(message.error),
                        type: hopeless.has(type) ? 'stop' : type === 'input_error' ? 'setup' : 'retry',
                    }];
                },
            };
        },
    };
}

/** https://platform.openai.com/docs/guides/realtime-transcription */
export function openAi(key: string): LiveService {
    return {
        name: 'OpenAI',
        rate: 24000,
        call({ language, terms }) {
            const parts = new Map<string, string>();
            const keywords = terms.map(term => term.replace(/[<>\r\n]/g, ' ').trim()).filter(Boolean);
            return {
                url: 'wss://api.openai.com/v1/realtime?intent=transcription',
                headers: { Authorization: `Bearer ${key}` },
                hello: JSON.stringify({
                    type: 'session.update',
                    session: {
                        type: 'transcription',
                        audio: {
                            input: {
                                format: { type: 'audio/pcm', rate: 24000 },
                                transcription: {
                                    model: 'gpt-live-transcribe',
                                    languages: [language.iso639],
                                    ...(keywords.length ? { keywords } : {}),
                                },
                                turn_detection: null, // we tell it when the speaker paused
                            },
                        },
                    },
                }),
                chunkMs: 100,
                sound: pcm => JSON.stringify({ type: 'input_audio_buffer.append', audio: pcm.toString('base64') }),
                pause: '{"type":"input_audio_buffer.commit"}',
                read(message) {
                    const item = String(message.item_id ?? '');
                    switch (message.type) {
                        case 'conversation.item.input_audio_transcription.delta': {
                            const soFar = (parts.get(item) ?? '') + (message.delta ?? '');
                            parts.set(item, soFar);
                            return soFar.trim() ? [text(soFar, false)] : [];
                        }
                        case 'conversation.item.input_audio_transcription.completed': {
                            const whole = message.transcript || parts.get(item) || '';
                            parts.delete(item);
                            return whole.trim() ? [text(whole, true)] : [];
                        }
                        case 'conversation.item.input_audio_transcription.failed': {
                            const soFar = parts.get(item) ?? '';
                            parts.delete(item);
                            return soFar.trim() ? [text(soFar, true)] : [];
                        }
                        case 'error': {
                            const code = String(message.error?.code ?? '');
                            if (code === 'input_audio_buffer_commit_empty') return [];
                            const hopeless = code === 'invalid_api_key' || code === 'insufficient_quota';
                            const refused = message.error?.type === 'invalid_request_error';
                            return [{
                                kind: 'problem',
                                message: String(message.error?.message ?? 'unknown error'),
                                type: hopeless ? 'stop' : refused ? 'setup' : 'retry',
                            }];
                        }
                        default:
                            return [];
                    }
                },
            };
        },
    };
}
