// "Make it shorter", said aloud to Eagle, changes the last answer.

const SPOKEN: [RegExp, string][] = [
    [/(make|keep) (it|that|this) (a (bit|little) )?(shorter|short|brief)/, 'shorten'],
    [/shorten (it|that|this)/, 'shorten'],
    [/(make|say) (it|that|this) (a (bit|little) )?(simpler|easier)|simplify (it|that|this)/, 'Say it in simpler words'],
    [/(make (it|that|this) (a (bit|little) )?longer|expand on (it|that|this)|add more detail)/, 'expand'],
    [/(rephrase|reword) (it|that|this)|say (it|that|this) differently/, 'Say it in other words'],
    [/(add|give me) an example/, 'Add an example'],
    [/(make|say) (it|that|this) (sound )?more (confident|casual|formal)(ly)?/, ''],
];
const POLITE = /^(eagle|ok|okay|please|now|can you|could you)[ ,]+|[ ,]+(please|now|eagle)$/;

/**
 * What to change, or null. Only a sentence that is nothing but the request counts: in an
 * interview people say "let me add an example" about their own story all the time.
 */
export function spokenRequest(text: string): string | null {
    let said = text.toLowerCase().replace(/[.!?]+$/g, '').trim();
    while (POLITE.test(said)) said = said.replace(POLITE, '');
    for (const [pattern, request] of SPOKEN) {
        const found = said.match(new RegExp(`^(?:${pattern.source})$`));
        if (found) return request || `Make it sound more ${/confident|casual|formal/.exec(said)![0]}`;
    }
    return null;
}
