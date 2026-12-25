// Turns AI provider errors into one plain sentence for the overlay, instead of the old
// "Could you repeat that?" stand-in that hid every failure.

export function isModelMissingError(e: any): boolean {
    const status = e?.status ?? e?.response?.status;
    const msg = String(e?.message || '');
    return status === 404
        || /model_not_found|not_found_error|does not exist|model[^.]{0,60}not (found|available|supported)|unknown model|invalid model|decommissioned|model.{0,80}no longer (available|supported)/i.test(msg);
}

export function describeAiError(e: any): string {
    const status = e?.status ?? e?.response?.status;
    const raw = String(e?.error?.message || e?.message || e || 'Unknown error').replace(/\s+/g, ' ').trim();
    const short = raw.length > 160 ? raw.slice(0, 157) + '...' : raw;

    if (/No (LLM|AI) provider/i.test(raw)) {
        return 'No AI key is set up. Add an OpenAI, Claude, Groq or Gemini key in Settings → AI Providers.';
    }
    if (status === 401 || status === 403 || /invalid[_ ]?(x-)?api[_ ]?key|incorrect api key|authentication|unauthori[sz]ed|permission/i.test(raw)) {
        return `The AI key was refused. Check it in Settings → AI Providers. (${short})`;
    }
    if (status === 402 || /insufficient_quota|quota|credit balance|billing|payment/i.test(raw)) {
        return `The AI account has no credit left. Add credit with the provider, or pick another provider in Settings. (${short})`;
    }
    if (status === 429 || /rate limit|too many requests|overloaded/i.test(raw)) {
        return `The AI provider is busy or rate-limited. Try again in a moment. (${short})`;
    }
    if (isModelMissingError(e)) {
        return `The AI model isn't available on your account. Pick another model in Settings. (${short})`;
    }
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|fetch failed|socket hang up/i.test(raw)) {
        return `Couldn't reach the AI provider. Check your internet connection. (${short})`;
    }
    return short;
}
