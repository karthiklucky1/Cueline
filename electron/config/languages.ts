// Languages people can speak in the meeting, and languages for the answers.
// The ids are saved in the settings, so don't rename them.

export interface LanguageOption {
    label: string;
    /** With the country, like en-US. */
    bcp47: string;
    /** Only the language, like en. */
    iso639: string;
    group: string;
}

/** English is often mixed, so Google may also listen for these. */
export interface EnglishVariant extends LanguageOption { alternates: string[] }

const ENGLISH: [id: string, country: string, bcp47: string][] = [
    ['english-us', 'United States', 'en-US'],
    ['english-uk', 'United Kingdom', 'en-GB'],
    ['english-in', 'India', 'en-IN'],
    ['english-au', 'Australia', 'en-AU'],
    ['english-ca', 'Canada', 'en-CA'],
];

const OTHERS: [name: string, bcp47: string][] = [
    ['Telugu', 'te-IN'], ['Hindi', 'hi-IN'],
    ['Chinese', 'zh-CN'], ['French', 'fr-FR'], ['German', 'de-DE'], ['Italian', 'it-IT'], ['Japanese', 'ja-JP'],
    ['Korean', 'ko-KR'], ['Portuguese', 'pt-PT'], ['Russian', 'ru-RU'], ['Spanish', 'es-ES'], ['Turkish', 'tr-TR'],
];

function english(country: string, bcp47: string): EnglishVariant {
    const alternates = ENGLISH.map(e => e[2]).filter(other => other !== bcp47);
    return { label: country, bcp47, iso639: 'en', group: 'English', alternates };
}

export const RECOGNITION_LANGUAGES: Record<string, LanguageOption> = Object.fromEntries([
    ...ENGLISH.map(([id, country, bcp47]) => [id, english(country, bcp47)]),
    ...OTHERS.map(([name, bcp47]) => [name.toLowerCase(), {
        label: name === 'Chinese' ? 'Chinese (Simplified)' : name, bcp47, iso639: bcp47.slice(0, 2), group: name,
    }]),
]);

export const ANSWER_LANGUAGES = ['English', ...OTHERS.map(([name]) => name)].sort();
