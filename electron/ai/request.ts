// What is sent to an AI service, whichever one it is.

export interface Picture {
    /** image/jpeg or image/png */
    type: string;
    base64: string;
}

export interface AiRequest {
    model: string;
    /** How to answer. */
    system: string;
    /** What to answer. */
    message: string;
    pictures: Picture[];
}

export type Words = AsyncGenerator<string, void, unknown>;
/** Sends one request and gives the answer in pieces. Leaving the loop early closes the connection. */
export type Ask = (request: AiRequest) => Words;
