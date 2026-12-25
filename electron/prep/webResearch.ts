// Looks a topic up on the web with the AI provider the user already has a key for, and
// returns notes with their sources. Clients are passed in, so this is unit tested with
// fake ones. See docs/PREP.md.

export interface Research {
    text: string;
    sources: Array<{ title: string; url: string }>;
    suggestionsHtml?: string;
}

export interface ResearchProvider {
    name: 'claude' | 'openai' | 'gemini';
    client: any;
    /** Tried in order when the provider says a model is missing or can't search. */
    models: string[];
}

export function researchPrompt(topic: string, meeting: string, today: Date): string {
    return `Research this topic on the web so the user can prepare for a ${meeting}. Today is ${today.toISOString().slice(0, 10)}.

TOPIC: ${topic}

Write notes the user can read in three minutes and check:
## In short
Two or three sentences.
## Key facts
Five to eight bullets with names, dates and figures. Say how recent each figure is.
## Likely questions
Four to six questions they may be asked, each with a one-sentence answer.
## Check before you use
Anything uncertain, disputed or not found.

Use only what the search results support. If sources disagree, say so. Plain words, no introduction or closing.`;
}

function uniqueSources(items: Array<{ title?: string | null; url?: string | null }>): Research['sources'] {
    const seen = new Map<string, string>();
    for (const { title, url } of items) {
        if (url && /^https?:\/\//.test(url) && !seen.has(url)) seen.set(url, title || url);
    }
    return [...seen].map(([url, title]) => ({ title, url }));
}

async function withClaude(client: any, model: string, prompt: string): Promise<Research> {
    const messages: any[] = [{ role: 'user', content: prompt }];
    const blocks: any[] = [];
    // A long search can pause; sending the reply back unchanged continues it
    for (let turn = 0; turn < 4; turn++) {
        const response = await client.messages.create({
            model,
            max_tokens: 8000,
            messages,
            tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }],
        });
        blocks.push(...response.content);
        if (response.stop_reason !== 'pause_turn') break;
        messages.push({ role: 'assistant', content: response.content });
    }
    // Text before the last search is Claude saying what it will look up, not the notes
    const lastSearch = blocks.map(b => b.type).lastIndexOf('web_search_tool_result');
    const answer = blocks.slice(lastSearch + 1).filter(b => b.type === 'text');
    return {
        text: answer.map(b => b.text).join('').trim(),
        sources: uniqueSources(answer.flatMap(b => b.citations ?? [])),
    };
}

async function withOpenai(client: any, model: string, prompt: string): Promise<Research> {
    const response = await client.responses.create({ model, input: prompt, tools: [{ type: 'web_search' }], tool_choice: 'required' });
    const annotations = (response.output ?? [])
        .filter((item: any) => item.type === 'message')
        .flatMap((item: any) => item.content ?? [])
        .flatMap((part: any) => part.annotations ?? []);
    return {
        text: String(response.output_text ?? '').trim(),
        sources: uniqueSources(annotations.filter((a: any) => a.type === 'url_citation')),
    };
}

async function withGemini(client: any, model: string, prompt: string): Promise<Research> {
    const response = await client.models.generateContent({ model, contents: prompt, config: { tools: [{ googleSearch: {} }] } });
    const grounding = response.candidates?.[0]?.groundingMetadata;
    return {
        text: String(response.text ?? '').trim(),
        sources: uniqueSources((grounding?.groundingChunks ?? []).map((c: any) => ({ title: c.web?.title, url: c.web?.uri }))),
        suggestionsHtml: grounding?.searchEntryPoint?.renderedContent,
    };
}

const RUNNERS = { claude: withClaude, openai: withOpenai, gemini: withGemini };

/** True when another model or provider may work: the request itself was refused. */
function isWrongModel(error: any): boolean {
    return error?.status === 400 || error?.status === 404;
}

export async function researchTopic(providers: ResearchProvider[], prompt: string): Promise<Research> {
    if (!providers.length) {
        throw new Error('Prep needs an API key from Claude, OpenAI or Gemini, because those can search the web. Add one in Settings.');
    }
    let lastError: unknown;
    for (const provider of providers) {
        for (const model of provider.models) {
            try {
                const research = await RUNNERS[provider.name](provider.client, model, prompt);
                if (!research.text) throw new Error(`${provider.name} returned no notes.`);
                return research;
            } catch (e) {
                console.warn(`[Prep] ${provider.name} (${model}) failed:`, (e as any)?.message || e);
                lastError = e;
                if (!isWrongModel(e)) break; // same trouble with every model: go to the next provider
            }
        }
    }
    throw lastError;
}
