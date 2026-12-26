// One meeting from start to end: the sound, what is said, the answers, and saving it.

import { randomUUID } from 'crypto';
import { AI } from '../ai/AI';
import type { MeetingStart } from '../api';
import { MeetingSound, type Side } from '../audio/MeetingSound';
import { record } from '../audio/recorder';
import { expectedWords, pickedAgent, savedBackground } from '../answers/background';
import { liveInstructions } from '../answers/writer';
import { LiveCallManager } from '../autodetect/LiveCallManager';
import { handle, tell } from '../ipc';
import { toAgent, toMeetingType } from '../meeting/meetingTypes';
import { createSpeech, type Heard, type SpeechListener } from '../speech';
import { StealthManager } from '../stealth/StealthManager';
import { speechChoice } from '../storage/speechChoice';
import { savedKeys } from '../storage/keys';
import { meetings } from '../storage/meetings';
import { appSettings } from '../storage/settings';
import { takeWhole } from '../windows/screenshots';
import type { Windows } from '../windows/Windows';
import { Answers } from './Answers';
import { EarlyStart } from './EarlyStart';
import { fixReadAloud } from './readAloud';
import { MeetingSaver } from './saveMeeting';
import { Talk } from './Talk';

/** The microphone notices a pause after 700 ms. Wait a little longer in case the person goes on. */
const MY_PAUSE_MS = 200;
const TIME_OF = { interview: 'interviewAt', work: 'workMeetingAt' } as const;
const PROBLEM_EVERY_MS = 3000;

/** The speech service from Settings, ready for one voice. */
export function openSpeech(pauseMs = MY_PAUSE_MS): SpeechListener {
    const saved = savedKeys();
    const speech = createSpeech(speechChoice(saved.get('sttProvider')), { pauseMs, terms: () => expectedWords() });
    speech.setRecognitionLanguage(saved.get('sttLanguage'));
    return speech;
}

export class Meeting {
    private talk = new Talk(Date.now());
    private about: { title?: string; calendarEventId?: string } = {};
    private active = false;
    private paused = false;
    private problemAt = 0;
    private readonly answers: Answers;
    private readonly saver: MeetingSaver;
    private readonly live: LiveCallManager;
    private readonly stealth: StealthManager;
    private readonly early = new EarlyStart({
        inMeeting: () => this.active,
        startsAt: () => appSettings().get(TIME_OF[pickedAgent()]),
        warm: () => {
            savedBackground.documents(''); // builds the search index, so the first question doesn't wait for it
            return this.ai.warm(liveInstructions(toMeetingType(appSettings().get('meetingType')), savedBackground, this.ai.readsAhead));
        },
    });
    private readonly sound = new MeetingSound({
        record,
        createSpeech: side => openSpeech(side === 'user' ? MY_PAUSE_MS : 0),
        onText: (side, words) => this.heard(side, words),
        onProblem: (where, error) => this.problem(where, error),
        practice: () => this.live,
    });

    constructor(private readonly ai: AI, private readonly windows: Windows, isHidden: () => boolean) {
        this.answers = new Answers(() => this.talk, {
            ai,
            background: savedBackground,
            meetingType: () => toMeetingType(appSettings().get('meetingType')),
            tell: news => tell('answer', news),
            failed: problem => this.live.practiceAiError(problem),
        });
        this.saver = new MeetingSaver(meetings(), ai, () => tell('meetingsUpdated'), () => savedBackground.profile());

        this.stealth = new StealthManager({
            isMeetingActive: () => this.active,
            isUndetectable: isHidden,
            getShareWindows: () => [windows.meetingWindow, ...windows.popups],
            setOverlayLevel: level => windows.setLevel(level),
        });
        this.live = new LiveCallManager({
            isMeetingActive: () => this.active,
            isUndetectable: isHidden,
            runWhatToAnswer: (question, pictures, guide, short) => this.answers.live({ question, pictures, guide, short }),
            answerIfAsked: (question, pictures, guide, heard, begin) => this.answers.live({ question, pictures, guide, quiet: { lane: heard ? 'heard' : 'seen', begin } }),
            takePicture: () => takeWhole(windows, isHidden()).then(picture => picture.path),
            replaceAnswer: () => this.answers.replace(),
            getLastQuestion: () => this.talk.lastFromThem(),
            getOverlayWindow: () => windows.meetingWindow,
            // Never pop up while Eagle is hidden for a screen share
            showOverlayInactive: () => { if (!this.stealth.isHiddenForShare()) windows.showMeetingQuietly(); },
            setOverlayOpacity: opacity => windows.setOpacity(opacity),
            getAudioRates: () => ({ systemRate: this.sound.otherSideRate, sttRate: this.sound.otherSideRate }),
        });
        this.answerCalls();
        this.early.watch();
        this.saver.finishOld().catch(error => console.error('[Meeting] Old meetings were not finished:', error));
    }

    private answerCalls(): void {
        handle('startMeeting', start => { this.start(start); return { success: true }; });
        handle('endMeeting', () => this.end());
        handle('pauseListening', () => this.listen(false));
        handle('resumeListening', () => this.listen(true));
        handle('finishMyWords', () => this.sound.finishMine());

        handle('answerNow', async pictures => {
            this.live.onManualAnswer(); // so the same question isn't answered again by itself
            await this.answers.live({ pictures });
        });
        handle('changeAnswer', how => this.answers.change(String(how)));
        handle('recap', () => this.answers.recap());
        handle('remindMe', () => this.answers.remind());
        handle('suggestQuestions', () => this.answers.questions());
        handle('askEagle', question => this.answers.ask(question));
        handle('getMeetingTime', agent => appSettings().get(TIME_OF[toAgent(agent)]) ?? null);
        handle('setMeetingTime', (typedAgent, at) => {
            const agent = toAgent(typedAgent);
            const time = at === null ? null : Date.parse(at);
            if (time !== null && !(time > Date.now())) return { success: false, error: 'Pick a time that is still to come.' };
            const saved = time === null ? null : new Date(time).toISOString();
            appSettings().set(TIME_OF[agent], saved);
            tell('meetingTimeChanged', { agent, at: saved });
            void this.early.check();
            return { success: true };
        });
        handle('startOver', () => {
            this.answers.cancel();
            this.talk.startOver(Date.now());
        });
    }

    /** From the calendar reminder, or from the home window. */
    start({ microphone, speaker, title, calendarEventId }: MeetingStart): void {
        if (this.active) this.end();
        this.talk = new Talk(Date.now());
        this.about = { title, calendarEventId };
        this.active = true;
        this.paused = false;
        tell('sessionReset');
        tell('listening', { paused: false });
        this.live.onMeetingStart();
        void this.early.check();
        this.stealth.onMeetingStart();
        // The windows switch first; opening the microphone can take a moment
        setImmediate(() => { if (this.active) this.sound.start({ user: microphone || undefined, interviewer: speaker || undefined }); });
    }

    end(): void {
        if (!this.active) return;
        this.active = false;
        this.paused = false;
        this.live.onMeetingEnd();
        this.stealth.onMeetingEnd();
        this.sound.stop();
        this.answers.cancel();
        try {
            void this.saver.save(this.talk, this.about, Date.now(), randomUUID()).notes;
        } finally {
            this.talk = new Talk(Date.now());
            // A model picked during the meeting was for that meeting
            this.ai.model = savedKeys().get('defaultModel');
            tell('modelChanged', this.ai.model);
        }
    }

    /** The speech service, its key or the language changed. */
    reconnectSpeech(): void { this.sound.reconnect(); }

    /** True when the shortcut was one for the live call. */
    shortcut(id: string): boolean { return this.live.handleShortcut(id); }

    /** Gives back whether listening is paused now. */
    private listen(on: boolean): boolean {
        if (!this.active) return false;
        if (on === this.paused) {
            this.paused = !on;
            if (on) this.sound.start();
            else {
                this.live.onListeningPaused();
                this.sound.stop();
            }
            tell('listening', { paused: this.paused });
        }
        return this.paused;
    }

    private heard(speaker: Side, { text: words, isFinal: final }: Heard): void {
        if (!this.active) return;
        const text = speaker === 'user' && final ? fixReadAloud(words, this.talk.allAnswers.slice(-3)) : words;
        this.talk.hear(speaker, text, final, Date.now());
        this.live.onTranscript({ speaker, text, final });
        tell('transcript', { speaker, text, final });
        if (speaker === 'user' && final) this.answers.heardMe(text);
    }

    private problem(source: string, error: Error): void {
        console.error(`[Sound] ${source}:`, error);
        if (Date.now() - this.problemAt < PROBLEM_EVERY_MS) return; // a broken service reports many in a row
        this.problemAt = Date.now();
        tell('audioProblem', { source, message: String(error?.message || error).slice(0, 300) });
    }
}
