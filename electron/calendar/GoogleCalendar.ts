// Signs in to Google Calendar (read only), lists the next day's meetings and reminds you of them.
// Emits 'start' (CalendarEvent) and 'open' from the reminder.

import { Notification, app, safeStorage, shell } from 'electron';
import { createHash, randomBytes } from 'crypto';
import { EventEmitter } from 'events';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { isRecord, replaceFile } from '../storage/files';
import { handle } from '../ipc';
import { reminders, toEvents, type CalendarEvent } from './events';

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? '';
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? '';
const PORT = 11111;
const RETURN_URL = `http://localhost:${PORT}/auth/callback`; // registered with Google, keep as is
const SIGN_IN_MS = 5 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const REQUEST_MS = 15_000;

interface Tokens {
    accessToken: string;
    refreshToken: string;
    /** When the access token ends, in ms. */
    expiryDate: number;
}

/** Google says the sign-in itself is no longer valid. */
class SignedOut extends Error {}

class GoogleCalendar extends EventEmitter {
    private readonly file = path.join(app.getPath('userData'), 'calendar_tokens.enc');
    private tokens: Tokens | null = this.load();
    private timers: NodeJS.Timeout[] = [];

    answerCalls(): void {
        handle('calendarConnected', () => this.tokens !== null);
        handle('calendarDisconnect', () => this.signOut());
        handle('upcomingEvents', () => this.upcoming());
        handle('calendarConnect', async () => {
            try {
                await this.signIn();
                return { success: true };
            } catch (error) {
                return { success: false, error: error instanceof Error ? error.message : String(error) };
            }
        });
    }

    async signIn(): Promise<void> {
        if (!CLIENT_ID || !CLIENT_SECRET) {
            throw new Error('Calendar sign-in is not set up: this build has no Google client ID and secret.');
        }
        const state = randomBytes(16).toString('hex');
        const verifier = randomBytes(32).toString('base64url');
        const code = await this.waitForCode(state, `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
            client_id: CLIENT_ID,
            redirect_uri: RETURN_URL,
            response_type: 'code',
            scope: 'https://www.googleapis.com/auth/calendar.readonly',
            access_type: 'offline',
            prompt: 'consent', // without it Google leaves out the refresh token the second time
            state,
            code_challenge: createHash('sha256').update(verifier).digest('base64url'),
            code_challenge_method: 'S256',
        })}`);
        await this.askForTokens({ grant_type: 'authorization_code', code, redirect_uri: RETURN_URL, code_verifier: verifier });
        await this.upcoming();
    }

    signOut(): void {
        this.tokens = null;
        this.cancelReminders();
        fs.rmSync(this.file, { force: true });
    }

    /** Meetings in the next 24 hours. Also sets their reminders. */
    async upcoming(): Promise<CalendarEvent[]> {
        if (!this.tokens) return [];
        try {
            if (Date.now() > this.tokens.expiryDate - 60_000) {
                await this.askForTokens({ grant_type: 'refresh_token', refresh_token: this.tokens.refreshToken });
            }
            const now = Date.now();
            const answer = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${new URLSearchParams({
                timeMin: new Date(now).toISOString(),
                timeMax: new Date(now + DAY_MS).toISOString(),
                singleEvents: 'true',
                orderBy: 'startTime',
            })}`, { headers: { Authorization: `Bearer ${this.tokens.accessToken}` }, signal: AbortSignal.timeout(REQUEST_MS) });
            if (!answer.ok) throw new Error(`Google Calendar answered with ${answer.status}`);
            const events = toEvents(((await answer.json()) as any).items ?? []);
            this.remind(events);
            return events;
        } catch (error) {
            // Being offline is no reason to sign out
            if (error instanceof SignedOut) this.signOut();
            console.error('[Calendar] Could not load meetings:', error);
            return [];
        }
    }

    // ---- Signing in ----

    private waitForCode(state: string, signInUrl: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const finish = (error: Error | null, code = '') => {
                clearTimeout(timer);
                server.close();
                if (error) reject(error);
                else resolve(code);
            };
            const server = http.createServer((request, response) => {
                const url = new URL(request.url ?? '/', RETURN_URL);
                if (url.pathname !== '/auth/callback') {
                    response.writeHead(404).end();
                    return;
                }
                // Only the page we opened knows this value
                const code = url.searchParams.get('state') === state ? url.searchParams.get('code') : null;
                response.writeHead(code ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' });
                response.end(code ? 'Your calendar is connected. You can go back to Eagle.' : 'Eagle could not connect your calendar. Please try again.');
                finish(code ? null : new Error(url.searchParams.get('error') ?? 'Google sent no sign-in code.'), code ?? '');
            });
            const timer = setTimeout(() => finish(new Error('The sign-in took too long. Please try again.')), SIGN_IN_MS);
            server.on('error', error => finish(error));
            server.listen(PORT, 'localhost', () => void shell.openExternal(signInUrl));
        });
    }

    private async askForTokens(details: Record<string, string>): Promise<void> {
        const answer = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...details }),
            signal: AbortSignal.timeout(REQUEST_MS),
        });
        const data: any = await answer.json().catch(() => ({}));
        if (data.error === 'invalid_grant') throw new SignedOut('Google no longer accepts the saved sign-in.');
        if (!answer.ok) throw new Error(`Google sign-in answered with ${answer.status}: ${data.error_description ?? data.error ?? ''}`);
        this.tokens = {
            accessToken: data.access_token,
            refreshToken: data.refresh_token ?? this.tokens?.refreshToken ?? '',
            expiryDate: Date.now() + data.expires_in * 1000,
        };
        if (safeStorage.isEncryptionAvailable()) replaceFile(this.file, safeStorage.encryptString(JSON.stringify(this.tokens)));
        else console.warn('[Calendar] This system has no key store, so you will have to sign in again next time.');
    }

    private load(): Tokens | null {
        try {
            if (!fs.existsSync(this.file)) return null;
            const saved = JSON.parse(safeStorage.decryptString(fs.readFileSync(this.file)));
            return isRecord(saved) && saved.accessToken && saved.refreshToken ? saved as unknown as Tokens : null;
        } catch (error) {
            console.error('[Calendar] The saved sign-in could not be opened:', error);
            return null;
        }
    }

    // ---- Reminders ----

    private remind(events: CalendarEvent[]): void {
        this.cancelReminders();
        this.timers = reminders(events, Date.now()).map(({ event, waitMs }) => setTimeout(() => {
            const note = new Notification({
                title: 'Meeting starting soon',
                body: `"${event.title}" starts in 2 minutes. Start Eagle?`,
                actions: [{ type: 'button', text: 'Start meeting' }],
            });
            note.on('action', () => this.emit('start', event));
            note.on('click', () => this.emit('open'));
            note.show();
        }, waitMs));
    }

    private cancelReminders(): void {
        this.timers.forEach(clearTimeout);
        this.timers = [];
    }
}

let shared: GoogleCalendar | null = null;

/** Call after the app is ready. */
export function googleCalendar(): GoogleCalendar {
    shared ??= new GoogleCalendar();
    return shared;
}
