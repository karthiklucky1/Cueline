import curlToJson from '@bany/curl-to-json';

/** What is wrong with a curl command for an AI service of one's own, or '' when it can be used. */
export function curlProblem(command: string): string {
    const text = command.trim();
    if (!/^curl\s/i.test(text)) return 'Start the command with curl.';
    if (!text.includes('{{TEXT}}')) return 'Put {{TEXT}} where the question should go.';
    try {
        curlToJson(text);
        return '';
    } catch {
        return 'This curl command could not be read. Check the quotes.';
    }
}
