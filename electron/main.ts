import { savedKeys } from "./storage/keys"
import { APP_NAME, showAppName } from "./config/dataIdentity" // must stay first
import { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell } from "electron"
import path from "path"
import fs from "fs"
import { autoUpdater } from "electron-updater"
import { isUpdateRepoConfigured } from "./config/project"
if (!app.isPackaged) {
  require('dotenv').config();
}

// Handle stdout/stderr errors at the process level to prevent EIO crashes
// This is critical for Electron apps that may have their terminal detached
process.stdout?.on?.('error', () => { });
process.stderr?.on?.('error', () => { });

process.on('uncaughtException', (err) => {
  logToFile('[CRITICAL] Uncaught Exception: ' + (err.stack || err.message || err));
});

process.on('unhandledRejection', (reason, promise) => {
  logToFile('[CRITICAL] Unhandled Rejection at: ' + promise + ' reason: ' + (reason instanceof Error ? reason.stack : reason));
});

// Eagle: log to ~/Library/Logs/Eagle/eagle.log (Windows: %APPDATA%\cueline\logs) in every build,
// so problems can be diagnosed. Rotated at 5 MB. Stays on this computer.
let logFile: string | null = null;
function getLogFile(): string | null {
  if (logFile) return logFile;
  try {
    const dir = app.getPath('logs');
    require('fs').mkdirSync(dir, { recursive: true });
    logFile = path.join(dir, 'eagle.log');
    try {
      const st = require('fs').statSync(logFile);
      if (st.size > 5 * 1024 * 1024) require('fs').renameSync(logFile, logFile + '.old');
    } catch { /* no log yet */ }
  } catch {
    logFile = null;
  }
  return logFile;
}

const originalLog = console.log;
const originalWarn = console.warn;
const originalError = console.error;

const isDev = process.env.NODE_ENV === "development";

function logToFile(msg: string) {
  try {
    const file = getLogFile();
    if (!file) return;
    require('fs').appendFileSync(file, new Date().toISOString() + ' ' + msg.slice(0, 4000) + '\n');
  } catch (e) {
    // Ignore logging errors
  }
}

console.log = (...args: any[]) => {
  const msg = args.map(a => (a instanceof Error) ? a.stack || a.message : (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  logToFile('[LOG] ' + msg);
  try {
    originalLog.apply(console, args);
  } catch { }
};

console.warn = (...args: any[]) => {
  const msg = args.map(a => (a instanceof Error) ? a.stack || a.message : (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  logToFile('[WARN] ' + msg);
  try {
    originalWarn.apply(console, args);
  } catch { }
};

console.error = (...args: any[]) => {
  const msg = args.map(a => (a instanceof Error) ? a.stack || a.message : (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  logToFile('[ERROR] ' + msg);
  try {
    originalError.apply(console, args);
  } catch { }
};

import { initializeIpcHandlers } from "./ipcHandlers"
import { WindowHelper } from "./WindowHelper"
import { SettingsWindowHelper } from "./SettingsWindowHelper"
import { ModelSelectorWindowHelper } from "./ModelSelectorWindowHelper"
import { ScreenshotHelper } from "./ScreenshotHelper"
import { shortcuts } from "./shortcuts/Shortcuts"
import { ProcessingHelper } from "./ProcessingHelper"

import { IntelligenceManager } from "./IntelligenceManager"
import { LiveCallManager } from "./autodetect/LiveCallManager"
import { StealthManager } from './stealth/StealthManager'
import { MeetingSound, type Side } from "./audio/MeetingSound"
import { level, record } from "./audio/recorder"
import { createSpeech, type Heard, type SpeechListener } from "./speech"
import { ThemeManager } from "./ThemeManager"

import { appSettings } from "./storage/settings"
import { ReleaseNotesManager } from "./update/ReleaseNotesManager"
import { ensureOllama, stopOllama } from './ai/ollama'
import { googleCalendar } from './calendar/GoogleCalendar'

export class AppState {
  private static instance: AppState | null = null

  private windowHelper: WindowHelper
  public settingsWindowHelper: SettingsWindowHelper
  public modelSelectorWindowHelper: ModelSelectorWindowHelper
  private screenshotHelper: ScreenshotHelper
  public processingHelper: ProcessingHelper

  private intelligenceManager: IntelligenceManager
  private liveCall: LiveCallManager | null = null
  private stealth: StealthManager | null = null
  // Top bar Pause: audio off, session (transcript, answers) kept
  private isListeningPaused = false
  private themeManager: ThemeManager
  private knowledgeOrchestrator: any = null
  private tray: Tray | null = null
  private updateAvailable: boolean = false
  private disguiseMode: 'terminal' | 'settings' | 'activity' | 'none' = 'none'

  // View management
  private view: "queue" | "solutions" = "queue"
  private isUndetectable: boolean = false

  private problemInfo: {
    problem_statement: string
    input_format: Record<string, any>
    output_format: Record<string, any>
    constraints: Array<Record<string, any>>
    test_cases: Array<Record<string, any>>
  } | null = null // Allow null

  private hasDebugged: boolean = false
  private isMeetingActive: boolean = false; // Guard for session state leaks
  private _disguiseTimers: NodeJS.Timeout[] = []; // Track forceUpdate timeouts


  // Processing events
  public readonly PROCESSING_EVENTS = {
    //global states
    UNAUTHORIZED: "procesing-unauthorized",
    NO_SCREENSHOTS: "processing-no-screenshots",

    //states for generating the initial solution
    INITIAL_START: "initial-start",
    PROBLEM_EXTRACTED: "problem-extracted",
    SOLUTION_SUCCESS: "solution-success",
    INITIAL_SOLUTION_ERROR: "solution-error",

    //states for processing the debugging
    DEBUG_START: "debug-start",
    DEBUG_SUCCESS: "debug-success",
    DEBUG_ERROR: "debug-error"
  } as const

  constructor() {
    // 1. Load boot-critical settings first (used by WindowHelpers)
    const settingsManager = appSettings();
    this.isUndetectable = settingsManager.get('isUndetectable') ?? false;
    this.disguiseMode = settingsManager.get('disguiseMode') ?? 'none';
    console.log(`[AppState] Initialized with isUndetectable=${this.isUndetectable}, disguiseMode=${this.disguiseMode}`);

    // 2. Initialize Helpers with loaded state
    this.windowHelper = new WindowHelper(this)
    this.settingsWindowHelper = new SettingsWindowHelper()
    this.modelSelectorWindowHelper = new ModelSelectorWindowHelper()

    // 3. Initialize other helpers
    this.screenshotHelper = new ScreenshotHelper(this.view)
    this.processingHelper = new ProcessingHelper(this)

    this.windowHelper.setContentProtection(this.isUndetectable);
    this.settingsWindowHelper.setContentProtection(this.isUndetectable);
    this.modelSelectorWindowHelper.setContentProtection(this.isUndetectable);

    shortcuts().connect({
      toggle: () => this.toggleMainWindow(),
      move: way => this.windowHelper[`moveWindow${way}`](),
      changed: () => this.updateTrayMenu(),
      pressed: id => void this.onShortcut(id),
    });

    // Inject WindowHelper into other helpers
    this.settingsWindowHelper.setWindowHelper(this.windowHelper);
    this.modelSelectorWindowHelper.setWindowHelper(this.windowHelper);





    // Initialize IntelligenceManager with LLMHelper
    this.intelligenceManager = new IntelligenceManager(this.processingHelper.getLLMHelper())

    // Initialize ThemeManager
    this.themeManager = ThemeManager.getInstance()


    this.setupIntelligenceEvents()

    // Eagle live-call features: auto answers, chat watching, overlay transparency
    this.liveCall = new LiveCallManager({
      isMeetingActive: () => this.isMeetingActive,
      runWhatToAnswer: (question, imagePaths, hint, short) => this.intelligenceManager.runWhatShouldISay(question, 0.8, imagePaths, hint, short),
      getLastQuestion: () => this.intelligenceManager.getLastInterviewerTurn(),
      getOverlayWindow: () => this.getWindowHelper().getOverlayWindow(),
      // Never pop up while Eagle is hidden for a screen share
      showOverlayInactive: () => { if (!this.stealth?.isHiddenForShare()) this.getWindowHelper().showOverlayInactive() },
      isUndetectable: () => this.isUndetectable,
      setOverlayOpacity: (opacity) => this.getWindowHelper().setOverlayOpacity(opacity),
      broadcast: (channel, payload) => this.broadcast(channel, payload),
      cancelAnswer: () => this.intelligenceManager.cancelWhatToSay(),
      getAudioRates: () => ({ systemRate: this.sound.otherSideRate, sttRate: this.sound.otherSideRate }),
    })

    // Eagle: staying out of screen shares (test, Mac share watcher)
    this.stealth = new StealthManager({
      isMeetingActive: () => this.isMeetingActive,
      isUndetectable: () => this.isUndetectable,
      getShareWindows: () => [
        this.getWindowHelper().getOverlayWindow(),
        this.settingsWindowHelper.getSettingsWindow(),
        this.modelSelectorWindowHelper.getWindow(),
      ],
      getOverlayWindow: () => this.getWindowHelper().getOverlayWindow(),
      setOverlayLevel: (level) => this.getWindowHelper().setOverlayLevel(level),
      broadcast: (channel, payload) => this.broadcast(channel, payload),
    })

    // Setup Ollama IPC
    this.setupOllamaIpcHandlers()

    // --- NEW SYSTEM AUDIO PIPELINE (SOX + NODE GOOGLE STT) ---
    // LAZY INIT: Do not setup pipeline here to prevent launch volume surge.
    // this.setupSystemAudioPipeline()

    // Initialize Auto-Updater
    this.setupAutoUpdater()
  }

  private async onShortcut(actionId: string): Promise<void> {
    console.log(`[Main] Global shortcut triggered: ${actionId}`);
    try {
      if (this.liveCall?.handleShortcut(actionId)) {
        return;
      } else if (actionId === 'general:toggle-visibility') {
        this.toggleMainWindow();
      } else if (actionId === 'general:take-screenshot') {
        const screenshotPath = await this.takeScreenshot();
        const preview = await this.getImagePreview(screenshotPath);
        const mainWindow = this.getMainWindow();
        if (mainWindow) {
          mainWindow.webContents.send("screenshot-taken", {
            path: screenshotPath,
            preview
          });
        }
      } else if (actionId === 'general:selective-screenshot') {
        const screenshotPath = await this.takeSelectiveScreenshot();
        const preview = await this.getImagePreview(screenshotPath);
        const mainWindow = this.getMainWindow();
        if (mainWindow) {
          // preload.ts maps 'screenshot-attached' to onScreenshotAttached
          mainWindow.webContents.send("screenshot-attached", {
            path: screenshotPath,
            preview
          });
        }
      }
    } catch (e: any) {
      if (e.message !== "Selection cancelled") {
        console.error(`[Main] Error handling global shortcut ${actionId}:`, e);
      }
    }
  }

  private broadcast(channel: string, ...args: any[]): void {
    BrowserWindow.getAllWindows().forEach(win => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, ...args);
      }
    });
  }

  private setupAutoUpdater(): void {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false  // Manual install only via button

    autoUpdater.on("checking-for-update", () => {
      console.log("[AutoUpdater] Checking for update...")
      this.broadcast("update-checking")
    })

    autoUpdater.on("update-available", async (info) => {
      console.log("[AutoUpdater] Update available:", info.version)
      this.updateAvailable = true

      // Fetch structured release notes
      const releaseManager = ReleaseNotesManager.getInstance();
      const notes = await releaseManager.fetchReleaseNotes(info.version);

      // Notify renderer that an update is available with parsed notes if available
      this.broadcast("update-available", {
        ...info,
        parsedNotes: notes
      })
    })

    autoUpdater.on("update-not-available", (info) => {
      console.log("[AutoUpdater] Update not available:", info.version)
      this.broadcast("update-not-available", info)
    })

    autoUpdater.on("error", (err) => {
      console.error("[AutoUpdater] Error:", err)
      this.broadcast("update-error", err.message)
    })

    autoUpdater.on("download-progress", (progressObj) => {
      let log_message = "Download speed: " + progressObj.bytesPerSecond
      log_message = log_message + " - Downloaded " + progressObj.percent + "%"
      log_message = log_message + " (" + progressObj.transferred + "/" + progressObj.total + ")"
      console.log("[AutoUpdater] " + log_message)
      this.broadcast("download-progress", progressObj)
    })

    autoUpdater.on("update-downloaded", (info) => {
      console.log("[AutoUpdater] Update downloaded:", info.version)
      // Notify renderer that update is ready to install
      this.broadcast("update-downloaded", info)
    })

    // Start checking for updates with a 10-second delay
    if (!isUpdateRepoConfigured()) {
      console.log("[AutoUpdater] No update repository set in electron/config/project.ts; skipping update checks.");
      return;
    }
    setTimeout(() => {
      if (process.env.NODE_ENV === "development") {
        console.log("[AutoUpdater] Development mode: Running manual update check...");
        this.checkForUpdatesManual();
      } else {
        autoUpdater.checkForUpdatesAndNotify().catch(err => {
          console.error("[AutoUpdater] Failed to check for updates:", err);
        });
      }
    }, 10000);
  }

  private async checkForUpdatesManual(): Promise<void> {
    try {
      console.log('[AutoUpdater] Checking for updates manually via GitHub API...');
      const releaseManager = ReleaseNotesManager.getInstance();
      // Fetch latest release
      const notes = await releaseManager.fetchReleaseNotes('latest');

      if (notes) {
        const currentVersion = app.getVersion();
        const latestVersionTag = notes.version; // e.g., "v1.2.0" or "1.2.0"
        const latestVersion = latestVersionTag.replace(/^v/, '');

        console.log(`[AutoUpdater] Manual Check: Current=${currentVersion}, Latest=${latestVersion}`);

        if (this.isVersionNewer(currentVersion, latestVersion)) {
          console.log('[AutoUpdater] Manual Check: New version found!');
          this.updateAvailable = true;

          // Mock an info object compatible with electron-updater
          const info = {
            version: latestVersion,
            files: [] as any[],
            path: '',
            sha512: '',
            releaseName: notes.summary,
            releaseNotes: notes.fullBody
          };

          // Notify renderer
          this.broadcast("update-available", {
            ...info,
            parsedNotes: notes
          });
        } else {
          console.log('[AutoUpdater] Manual Check: App is up to date.');
          this.broadcast("update-not-available", { version: currentVersion });
        }
      }
    } catch (err) {
      console.error('[AutoUpdater] Manual update check failed:', err);
    }
  }

  private isVersionNewer(current: string, latest: string): boolean {
    const c = current.split('.').map(Number);
    const l = latest.split('.').map(Number);

    for (let i = 0; i < 3; i++) {
      const cv = c[i] || 0;
      const lv = l[i] || 0;
      if (lv > cv) return true;
      if (lv < cv) return false;
    }
    return false;
  }


  public async quitAndInstallUpdate(): Promise<void> {
    console.log('[AutoUpdater] quitAndInstall called - applying update...')

    // On macOS, unsigned apps can't auto-restart via quitAndInstall
    // Workaround: Open the folder containing the downloaded update so user can install manually
    if (process.platform === 'darwin') {
      try {
        // Get the downloaded update file path (e.g., .../Eagle-1.0.9-mac.zip)
        const updateFile = (autoUpdater as any).downloadedUpdateHelper?.file
        console.log('[AutoUpdater] Downloaded update file:', updateFile)

        if (updateFile) {
          const updateDir = path.dirname(updateFile)
          // Open the directory containing the update in Finder
          await shell.openPath(updateDir)
          console.log('[AutoUpdater] Opened update directory:', updateDir)

          // Quit the app so user can install new version
          setTimeout(() => app.quit(), 1000)
          return
        }
      } catch (err) {
        console.error('[AutoUpdater] Failed to open update directory:', err)
      }
    }

    // Fallback to standard quitAndInstall (works on Windows/Linux or if signed)
    setImmediate(() => {
      try {
        autoUpdater.quitAndInstall(false, true)
      } catch (err) {
        console.error('[AutoUpdater] quitAndInstall failed:', err)
        app.exit(0)
      }
    })
  }

  public async checkForUpdates(): Promise<void> {
    await autoUpdater.checkForUpdatesAndNotify()
  }

  public downloadUpdate(): void {
    autoUpdater.downloadUpdate()
  }

  private stopAudioTestSound: (() => void) | null = null
  private readonly sound = new MeetingSound({
    record,
    createSpeech: side => this.createSpeechListener(side),
    onText: (side, words) => this.routeTranscript(side, words),
    onProblem: (where, error) => {
      console.error(`[Sound] ${where}:`, error)
      this.reportAudioIssue(where, error)
    },
    practice: () => this.liveCall,
  })

  private createSpeechListener(speaker: Side): SpeechListener {
    const { ProfileStore } = require('./profile/ProfileStore');
    const saved = savedKeys();
    const provider = saved.get('sttProvider') || 'google';
    const settings: Record<string, { key?: string; region?: string; model?: string }> = {
      deepgram: { key: saved.get('deepgramApiKey') },
      soniox: { key: saved.get('sonioxApiKey') },
      elevenlabs: { key: saved.get('elevenLabsApiKey') },
      openai: { key: saved.get('openAiSttApiKey') },
      groq: { key: saved.get('groqSttApiKey'), model: saved.get('groqSttModel') },
      azure: { key: saved.get('azureApiKey'), region: saved.get('azureRegion') },
      ibmwatson: { key: saved.get('ibmWatsonApiKey'), region: saved.get('ibmWatsonRegion') },
    };
    console.log(`[Main] Speech-to-text for ${speaker}: ${provider}`);
    const stt = createSpeech({ provider, ...settings[provider] }, {
      // The mic reports a pause after 150 ms, so wait a little in case you go on.
      // The other side's audio already waits 800 ms.
      pauseMs: speaker === 'user' ? 400 : 0,
      terms: () => ProfileStore.getInstance().getKeyterms(),
    });
    stt.setRecognitionLanguage(saved.get('sttLanguage'));

    return stt;
  }

  /** Send one transcript segment everywhere it's used: AI context, auto-answer, search index, windows. */
  private routeTranscript(speaker: 'interviewer' | 'user', segment: { text: string, isFinal: boolean, confidence: number }): void {
      this.intelligenceManager.handleTranscript({
        speaker: speaker,
        text: segment.text,
        timestamp: Date.now(),
        final: segment.isFinal,
        confidence: segment.confidence
      });

      // Auto-answer: listens for questions and "it's in the chat" cues
      this.liveCall?.onTranscript({ speaker, text: segment.text, final: segment.isFinal });

      const helper = this.getWindowHelper();
      const payload = {
        speaker: speaker,
        text: segment.text,
        timestamp: Date.now(),
        final: segment.isFinal,
        confidence: segment.confidence
      };
      helper.getLauncherWindow()?.webContents.send('native-audio-transcript', payload);
      helper.getOverlayWindow()?.webContents.send('native-audio-transcript', payload);
  }

  /** The speech service or one of its keys changed in Settings. */
  public async reconfigureSttProvider(): Promise<void> {
    this.sound.reconnect()
  }

  /** Reports how loud the microphone is, from 0 to 1. Uses the same recording code as a meeting. */
  public startAudioTest(deviceId: string | undefined, report: (level: number) => void): void {
    this.stopAudioTest();
    this.stopAudioTestSound = record('microphone', deviceId, m => {
      if (m.sound) report(Math.sqrt(level(m.sound))) // the square root makes quiet speech visible on the bar
      else if (m.problem) console.error('[AudioTest]', m.problem)
    })
  }

  public stopAudioTest(): void {
    this.stopAudioTestSound?.()
    this.stopAudioTestSound = null
  }

  public finalizeMicSTT(): void {
    this.sound.finishMine()
  }

  public async startMeeting(metadata?: any): Promise<void> {
    console.log('[Main] Starting Meeting...', metadata);

    this.isMeetingActive = true;
    this.isListeningPaused = false;
    this.broadcast('eagle:listening', { paused: false });
    this.liveCall?.onMeetingStart();
    this.stealth?.onMeetingStart();
    if (metadata) {
      this.intelligenceManager.setMeetingMetadata(metadata);
    }

    // Emit session reset to clear UI state immediately
    this.getWindowHelper().getOverlayWindow()?.webContents.send('session-reset');
    this.getWindowHelper().getLauncherWindow()?.webContents.send('session-reset');

    // After the reply to the window, so that it can switch to the meeting view first
    const audio = metadata?.audio ?? {}
    setImmediate(() => {
      if (this.isMeetingActive) this.sound.start({ user: audio.inputDeviceId || undefined, interviewer: audio.outputDeviceId || undefined })
    })
  }

  /** Top bar Pause: stop listening but keep this session (transcript and answers). */
  public pauseListening(): boolean {
    if (!this.isMeetingActive || this.isListeningPaused) return this.isListeningPaused;
    console.log('[Main] Listening paused');
    this.isListeningPaused = true;
    this.liveCall?.onListeningPaused();
    this.sound.stop();
    this.broadcast('eagle:listening', { paused: true });
    return true;
  }

  /** Top bar Continue: listen again in the same session. */
  public resumeListening(): boolean {
    if (!this.isMeetingActive || !this.isListeningPaused) return false;
    console.log('[Main] Listening resumed');
    this.isListeningPaused = false;
    this.sound.start();
    this.broadcast('eagle:listening', { paused: false });
    return false;
  }

  public async endMeeting(): Promise<void> {
    console.log('[Main] Ending Meeting...');
    this.isMeetingActive = false; // Block new data immediately
    this.isListeningPaused = false;
    this.liveCall?.onMeetingEnd();
    this.stealth?.onMeetingEnd();

    this.sound.stop();

    // 4. Reset Intelligence Context & Save
    await this.intelligenceManager.stopMeeting();

    // 5. Revert to Default Model (One-Way Sync Revert)
    // This ensures next meeting starts with default, not the temporary one used in this session
    try {
      const cm = savedKeys();
      const defaultModel = cm.get('defaultModel');
      
      // Re-fetch custom providers to ensure context correctness
      const curlProviders = cm.get('curlProviders');
      const legacyProviders = cm.get('customProviders');
      const all = [...(curlProviders || []), ...(legacyProviders || [])];

      console.log(`[Main] Reverting model to default: ${defaultModel}`);
      this.processingHelper.getLLMHelper().setModel(defaultModel, all);

      // Broadcast revert to UI
      BrowserWindow.getAllWindows().forEach(win => {
        if (!win.isDestroyed()) win.webContents.send('model-changed', defaultModel);
      });

    } catch (e) {
      console.error("[Main] Failed to revert model:", e);
    }
  }

  private setupIntelligenceEvents(): void {
    const mainWindow = this.getMainWindow.bind(this)

    // Forward intelligence events to renderer
    this.intelligenceManager.on('assist_update', (insight: string) => {
      // Send to both if both exist, though mostly overlay needs it
      const helper = this.getWindowHelper();
      helper.getLauncherWindow()?.webContents.send('intelligence-assist-update', { insight });
      helper.getOverlayWindow()?.webContents.send('intelligence-assist-update', { insight });
    })

    this.intelligenceManager.on('suggested_answer', (answer: string, question: string, confidence: number) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-suggested-answer', { answer, question, confidence })
      }

    })

    this.intelligenceManager.on('suggested_answer_token', (token: string, question: string, confidence: number) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-suggested-answer-token', { token, question, confidence })
      }
    })

    this.intelligenceManager.on('refined_answer_token', (token: string, intent: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-refined-answer-token', { token, intent })
      }
    })

    this.intelligenceManager.on('refined_answer', (answer: string, intent: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-refined-answer', { answer, intent })
      }

    })

    this.intelligenceManager.on('recap', (summary: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-recap', { summary })
      }
    })

    this.intelligenceManager.on('recap_token', (token: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-recap-token', { token })
      }
    })

    this.intelligenceManager.on('follow_up_questions_update', (questions: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-follow-up-questions-update', { questions })
      }
    })

    this.intelligenceManager.on('follow_up_questions_token', (token: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-follow-up-questions-token', { token })
      }
    })

    this.intelligenceManager.on('manual_answer_started', () => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-manual-started')
      }
    })

    this.intelligenceManager.on('manual_answer_result', (answer: string, question: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-manual-result', { answer, question })
      }

    })

    this.intelligenceManager.on('mode_changed', (mode: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-mode-changed', { mode })
      }
    })

    this.intelligenceManager.on('error', (error: Error, mode: string) => {
      if (mode === 'what_to_say') this.liveCall?.practiceAiError(error.message)
      console.error(`[IntelligenceManager] Error in ${mode}:`, error)
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-error', { error: error.message, mode })
      }
    })
  }





  public updateGoogleCredentials(keyPath: string): void {
    console.log(`[AppState] Updating Google Credentials to: ${keyPath}`);
    // Set global environment variable so new instances pick it up
    process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;

    this.sound.reconnect();
  }

  public setRecognitionLanguage(key: string): void {
    console.log(`[AppState] Setting recognition language to: ${key}`);
    savedKeys().set('sttLanguage', key);
    this.sound.reconnect();
    this.processingHelper.getLLMHelper().setSttLanguage(key);
  }

  public static getInstance(): AppState {
    if (!AppState.instance) {
      AppState.instance = new AppState()
    }
    return AppState.instance
  }

  // Getters and Setters
  public getMainWindow(): BrowserWindow | null {
    return this.windowHelper.getMainWindow()
  }

  public getWindowHelper(): WindowHelper {
    return this.windowHelper
  }

  /** Eagle: show audio and speech-to-text problems in the overlay instead of failing silently. */
  private lastAudioIssueAt = 0;
  private reportAudioIssue(source: string, err: unknown): void {
    const now = Date.now();
    if (now - this.lastAudioIssueAt < 3000) return; // don't flood the screen
    this.lastAudioIssueAt = now;
    const message = (err instanceof Error ? err.message : String(err || 'Unknown error')).slice(0, 300);
    this.broadcast('eagle:audio-status', { level: 'error', source, message });
  }

  public getLiveCall(): LiveCallManager | null {
    return this.liveCall
  }

  public getIntelligenceManager(): IntelligenceManager {
    return this.intelligenceManager
  }

  public getThemeManager(): ThemeManager {
    return this.themeManager
  }

  public getKnowledgeOrchestrator(): any {
    return this.knowledgeOrchestrator;
  }

  public getView(): "queue" | "solutions" {
    return this.view
  }

  public setView(view: "queue" | "solutions"): void {
    this.view = view
    this.screenshotHelper.setView(view)
  }

  public isVisible(): boolean {
    return this.windowHelper.isVisible()
  }

  public getScreenshotHelper(): ScreenshotHelper {
    return this.screenshotHelper
  }

  public getProblemInfo(): any {
    return this.problemInfo
  }

  public setProblemInfo(problemInfo: any): void {
    this.problemInfo = problemInfo
  }

  public getScreenshotQueue(): string[] {
    return this.screenshotHelper.getScreenshotQueue()
  }

  public getExtraScreenshotQueue(): string[] {
    return this.screenshotHelper.getExtraScreenshotQueue()
  }

  // Window management methods
  public setupOllamaIpcHandlers(): void {
    ipcMain.handle('get-ollama-models', async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000); // 2s timeout for detection

        const response = await fetch('http://localhost:11434/api/tags', {
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (response.ok) {
          const data = await response.json();
          // data.models is an array of objects: { name: "llama3:latest", ... }
          return data.models.map((m: any) => m.name);
        }
        return [];
      } catch (error) {
        // console.warn("Ollama detection failed:", error);
        return [];
      }
    });
  }

  public createWindow(): void {
    this.windowHelper.createWindow()
  }

  public hideMainWindow(): void {
    this.windowHelper.hideMainWindow()
  }

  public showMainWindow(): void {
    this.windowHelper.showMainWindow()
  }

  /** Shows or hides whichever window is in use: the home window, or the meeting window. */
  public toggleMainWindow(): void {
    this.windowHelper.toggleMainWindow()
  }

  public setWindowDimensions(width: number, height: number): void {
    this.windowHelper.setWindowDimensions(width, height)
  }

  public clearQueues(): void {
    this.screenshotHelper.clearQueues()

    // Clear problem info
    this.problemInfo = null

    // Reset view to initial state
    this.setView("queue")
  }

  // Screenshot management methods
  public async takeScreenshot(): Promise<string> {
    if (!this.getMainWindow()) throw new Error("No main window available")

    const wasOverlayVisible = this.windowHelper.getOverlayWindow()?.isVisible() ?? false

    const screenshotPath = await this.screenshotHelper.takeScreenshot(
      () => this.hideMainWindow(),
      () => {
        if (wasOverlayVisible) {
          this.windowHelper.switchToOverlay()
        } else {
          this.showMainWindow()
        }
      }
    )

    return screenshotPath
  }

  public async takeSelectiveScreenshot(): Promise<string> {
    if (!this.getMainWindow()) throw new Error("No main window available")

    const wasOverlayVisible = this.windowHelper.getOverlayWindow()?.isVisible() ?? false

    const screenshotPath = await this.screenshotHelper.takeSelectiveScreenshot(
      () => this.hideMainWindow(),
      () => {
        if (wasOverlayVisible) {
          this.windowHelper.switchToOverlay()
        } else {
          this.showMainWindow()
        }
      }
    )

    return screenshotPath
  }

  public async getImagePreview(filepath: string): Promise<string> {
    return this.screenshotHelper.getImagePreview(filepath)
  }

  public async deleteScreenshot(
    path: string
  ): Promise<{ success: boolean; error?: string }> {
    return this.screenshotHelper.deleteScreenshot(path)
  }

  // New methods to move the window
  public moveWindowLeft(): void {
    this.windowHelper.moveWindowLeft()
  }

  public moveWindowRight(): void {
    this.windowHelper.moveWindowRight()
  }
  public moveWindowDown(): void {
    this.windowHelper.moveWindowDown()
  }
  public moveWindowUp(): void {
    this.windowHelper.moveWindowUp()
  }

  public centerAndShowWindow(): void {
    this.windowHelper.centerAndShowWindow()
  }

  public createTray(): void {
    this.showTray();
  }

  public showTray(): void {
    if (this.tray) return;

    // Files whose name ends in "Template" are coloured by macOS to fit a light or dark menu bar
    const folder = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'assets')
    const trayIcon = process.platform === 'darwin'
      ? nativeImage.createFromPath(path.join(folder, 'iconTemplate.png'))
      : nativeImage.createFromPath(path.join(folder, 'icon.png')).resize({ width: 16, height: 16 })

    this.tray = new Tray(trayIcon)
    this.tray.setToolTip('Eagle') // This tooltip might also need update if we change global shortcut, but global shortcut is removed.
    this.updateTrayMenu();

    // Double-click to show window
    this.tray.on('double-click', () => {
      this.centerAndShowWindow()
    })
  }

  public updateTrayMenu() {
    if (!this.tray) return;

    const screenshotAccel = shortcuts().keysFor('general:take-screenshot') || 'CommandOrControl+H';

    console.log('[Main] updateTrayMenu called. Screenshot Accelerator:', screenshotAccel);

    // Update tooltip for verification
    this.tray.setToolTip('Eagle');

    // Helper to format accelerator for display (e.g. CommandOrControl+H -> Cmd+H)
    const formatAccel = (accel: string) => {
      return accel
        .replace('CommandOrControl', 'Cmd')
        .replace('Command', 'Cmd')
        .replace('Control', 'Ctrl')
        .replace('OrControl', '') // Cleanup just in case
        .replace(/\+/g, '+');
    };

    const displayScreenshot = formatAccel(screenshotAccel);
    // We can also get the toggle visibility shortcut if desired
    const toggleKb = shortcuts().keysFor('general:toggle-visibility');
    const toggleAccel = toggleKb || 'CommandOrControl+B';
    const displayToggle = formatAccel(toggleAccel);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show Eagle',
        click: () => {
          this.centerAndShowWindow()
        }
      },
      {
        label: `Toggle Window (${displayToggle})`,
        click: () => {
          this.toggleMainWindow()
        }
      },
      {
        type: 'separator'
      },
      {
        label: `Take Screenshot (${displayScreenshot})`,
        accelerator: screenshotAccel,
        click: async () => {
          try {
            const screenshotPath = await this.takeScreenshot()
            const preview = await this.getImagePreview(screenshotPath)
            const mainWindow = this.getMainWindow()
            if (mainWindow) {
              mainWindow.webContents.send("screenshot-taken", {
                path: screenshotPath,
                preview
              })
            }
          } catch (error) {
            console.error("Error taking screenshot from tray:", error)
          }
        }
      },
      {
        type: 'separator'
      },
      {
        label: 'Quit',
        accelerator: 'Command+Q',
        click: () => {
          app.quit()
        }
      }
    ])

    this.tray.setContextMenu(contextMenu)
  }

  public hideTray(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }

  public setHasDebugged(value: boolean): void {
    this.hasDebugged = value
  }

  public getHasDebugged(): boolean {
    return this.hasDebugged
  }

  public setUndetectable(state: boolean): void {
    // Guard: skip if state hasn't actually changed to prevent
    // duplicate dock hide/show cycles from renderer feedback loops
    if (this.isUndetectable === state) return;

    console.log(`[Stealth] setUndetectable(${state}) called`);

    this.isUndetectable = state
    this.windowHelper.setContentProtection(state)
    this.settingsWindowHelper.setContentProtection(state)
    this.modelSelectorWindowHelper.setContentProtection(state)

    // Persist state via SettingsManager
    appSettings().set('isUndetectable', state);

    // Cancel all pending disguise timers to prevent their app.setName() calls
    // from re-registering the dock icon after we hide it
    if (state) {
      for (const timer of this._disguiseTimers) {
        clearTimeout(timer);
      }
      this._disguiseTimers = [];
    }

    // Broadcast state change to all relevant windows
    this._broadcastToAllWindows('undetectable-changed', state);

    // --- STEALTH MODE LOGIC (restored from working version a820380) ---
    if (process.platform === 'darwin') {
      const activeWindow = this.windowHelper.getMainWindow();

      // Determine the truly active window to restore focus to
      const settingsWindow = this.settingsWindowHelper.getSettingsWindow();
      let targetFocusWindow = activeWindow;

      if (settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.isVisible()) {
        targetFocusWindow = settingsWindow;
      }

      // Temporarily ignore blur to prevent popups from closing during dock hide/show
      const modelSelectorWindow = this.modelSelectorWindowHelper.getWindow();
      const isModelSelectorVisible = modelSelectorWindow && !modelSelectorWindow.isDestroyed() && modelSelectorWindow.isVisible();

      if (targetFocusWindow && (targetFocusWindow === settingsWindow)) {
        this.settingsWindowHelper.setIgnoreBlur(true);
      }
      if (isModelSelectorVisible) {
        this.modelSelectorWindowHelper.setIgnoreBlur(true);
      }

      if (state) {
        console.log('[Stealth] Calling app.dock.hide()');
        app.dock.hide();
        this.hideTray();

        // Focus the window directly without calling .show() 
        // (.show() can cause macOS to re-register the dock icon)
        if (targetFocusWindow && !targetFocusWindow.isDestroyed()) {
          targetFocusWindow.focus();
        }
      } else {
        console.log('[Stealth] Calling app.dock.show()');
        app.dock.show();
        this.showTray();

        // Restore focus when coming back to foreground/dock mode
        if (targetFocusWindow && !targetFocusWindow.isDestroyed() && targetFocusWindow.isVisible()) {
          targetFocusWindow.focus();
        }
      }

      // Re-enable blur handling after the transition logic has settled
      if (targetFocusWindow && (targetFocusWindow === settingsWindow)) {
        setTimeout(() => {
          this.settingsWindowHelper.setIgnoreBlur(false);
        }, 500);
      }
      if (isModelSelectorVisible) {
        setTimeout(() => {
          this.modelSelectorWindowHelper.setIgnoreBlur(false);
        }, 500);
      }
    }
  }

  public getUndetectable(): boolean {
    return this.isUndetectable
  }

  public setDisguise(mode: 'terminal' | 'settings' | 'activity' | 'none'): void {
    this.disguiseMode = mode;
    appSettings().set('disguiseMode', mode);

    // Apply the disguise regardless of undetectable state
    // (disguise affects Activity Monitor name via process.title,
    //  dock icon only updates when NOT in stealth)
    this._applyDisguise(mode);
  }

  public applyInitialDisguise(): void {
    this._applyDisguise(this.disguiseMode);
  }

  private _applyDisguise(mode: 'terminal' | 'settings' | 'activity' | 'none'): void {
    let appName = APP_NAME;
    let iconPath = "";

    const isWin = process.platform === 'win32';
    const isMac = process.platform === 'darwin';

    switch (mode) {
      case 'terminal':
        appName = isWin ? "Command Prompt " : "Terminal ";
        if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/win/terminal.png")
            : path.join(app.getAppPath(), "assets/fakeicon/win/terminal.png");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/mac/terminal.png")
            : path.join(app.getAppPath(), "assets/fakeicon/mac/terminal.png");
        }
        break;
      case 'settings':
        appName = isWin ? "Settings " : "System Settings ";
        if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/win/settings.png")
            : path.join(app.getAppPath(), "assets/fakeicon/win/settings.png");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/mac/settings.png")
            : path.join(app.getAppPath(), "assets/fakeicon/mac/settings.png");
        }
        break;
      case 'activity':
        appName = isWin ? "Task Manager " : "Activity Monitor ";
        if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/win/activity.png")
            : path.join(app.getAppPath(), "assets/fakeicon/win/activity.png");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/mac/activity.png")
            : path.join(app.getAppPath(), "assets/fakeicon/mac/activity.png");
        }
        break;
      case 'none':
        appName = APP_NAME;
        if (isMac) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "eagle.icns")
            : path.join(app.getAppPath(), "assets/eagle.icns");
        } else if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/icons/win/icon.ico")
            : path.join(app.getAppPath(), "assets/icons/win/icon.ico");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "icon.png")
            : path.join(app.getAppPath(), "assets/icon.png");
        }
        break;
    }

    console.log(`[AppState] Applying disguise: ${mode} (${appName}) on ${process.platform}`);

    // 1. Update process title (affects Activity Monitor / Task Manager)
    process.title = appName;

    // 2. Update app name (affects macOS Menu / Dock)
    // Skip when undetectable — app.setName() causes macOS to re-register
    // the app and re-show the dock icon even after dock.hide()
    if (!this.isUndetectable) {
      app.setName(appName);
    }

    if (isMac) {
      process.env.CFBundleName = appName.trim();
    }

    // 3. Update App User Model ID (Windows Taskbar grouping)
    if (isWin) {
      // Use unique AUMID per disguise to avoid grouping with the real app
      app.setAppUserModelId(`com.eagle.assistant.${mode}`);
    }

    // 4. Update Icons
    if (fs.existsSync(iconPath)) {
      const image = nativeImage.createFromPath(iconPath);

      if (isMac) {
        // Skip dock icon update when dock is hidden to avoid potential flicker
        if (!this.isUndetectable) {
          app.dock.setIcon(image);
        }
      } else {
        // Windows/Linux: Update all window icons
        this.windowHelper.getLauncherWindow()?.setIcon(image);
        this.windowHelper.getOverlayWindow()?.setIcon(image);
        this.settingsWindowHelper.getSettingsWindow()?.setIcon(image);
      }
    } else {
      console.warn(`[AppState] Disguise icon not found: ${iconPath}`);
    }

    // 5. Update Window Titles
    const launcher = this.windowHelper.getLauncherWindow();
    if (launcher && !launcher.isDestroyed()) {
      launcher.setTitle(appName.trim());
      launcher.webContents.send('disguise-changed', mode);
    }

    const overlay = this.windowHelper.getOverlayWindow();
    if (overlay && !overlay.isDestroyed()) {
      overlay.setTitle(appName.trim());
      overlay.webContents.send('disguise-changed', mode);
    }

    const settingsWin = this.settingsWindowHelper.getSettingsWindow();
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.setTitle(appName.trim());
      settingsWin.webContents.send('disguise-changed', mode);
    }

    // Cancel any stale forceUpdate timeouts from previous disguise changes
    for (const timer of this._disguiseTimers) {
      clearTimeout(timer);
    }
    this._disguiseTimers = [];

    // Force periodic updates to ensure process title sticks
    const forceUpdate = () => {
      process.title = appName;
      // Only call app.setName when NOT in stealth — it causes dock to re-show
      if (isMac && !this.isUndetectable) {
        app.setName(appName);
      }
    };

    // Helper to queue a timeout and remove it from array once executed smoothly
    const scheduleUpdate = (ms: number) => {
      const ts = setTimeout(() => {
        forceUpdate();
        this._disguiseTimers = this._disguiseTimers.filter(t => t !== ts);
      }, ms);
      this._disguiseTimers.push(ts);
    };

    scheduleUpdate(200);
    scheduleUpdate(1000);
    scheduleUpdate(5000);
  }

  // Helper: broadcast an IPC event to all windows
  private _broadcastToAllWindows(channel: string, ...args: any[]): void {
    const windows = [
      this.windowHelper.getMainWindow(),
      this.windowHelper.getLauncherWindow(),
      this.windowHelper.getOverlayWindow(),
      this.settingsWindowHelper.getSettingsWindow(),
      this.modelSelectorWindowHelper.getWindow(),
    ];
    const sent = new Set<number>();
    for (const win of windows) {
      if (win && !win.isDestroyed() && !sent.has(win.id)) {
        sent.add(win.id);
        win.webContents.send(channel, ...args);
      }
    }
  }

  public getDisguise(): string {
    return this.disguiseMode;
  }
}

// Application initialization

async function initializeApp() {
  // 2. Wait for app to be ready
  await app.whenReady()
  showAppName()

  // 3. Initialize Managers
  // Initialize CredentialsManager and load keys explicitly
  // This fixes the issue where keys (especially in production) aren't loaded in time for RAG/LLM
  savedKeys(); // opens the encrypted file now, so the keys are ready for what follows

  // 4. Initialize State
  const appState = AppState.getInstance()

  // Explicitly load credentials into helpers
  appState.processingHelper.loadStoredCredentials();

  // Initialize IPC handlers before window creation
  initializeIpcHandlers(appState)

  // Apply the full disguise payload (names, dock icon, AUMID) early
  appState.applyInitialDisguise();

  app.whenReady().then(() => {
    // Local AI: only when it's the chosen model. Settings starts it when you open the AI page.
    if (savedKeys().get('defaultModel').startsWith('ollama-')) void ensureOllama();

    // NOTE: CredentialsManager.init() and loadStoredCredentials() are already called
    // above before this block — do NOT call them again here to avoid double key-load.

    // Load stored Google Service Account path (for Speech-to-Text)
    const storedServiceAccountPath = savedKeys().get('googleServiceAccountPath');
    if (storedServiceAccountPath) {
      console.log("[Init] Loading stored Google Service Account path");
      appState.updateGoogleCredentials(storedServiceAccountPath);
    }

    console.log("App is ready")

    appState.createWindow()

    // Apply initial stealth state based on isUndetectable setting
    if (appState.getUndetectable()) {
      // Stealth mode: hide dock and tray
      if (process.platform === 'darwin') {
        app.dock.hide();
      }
    } else {
      // Normal mode: show dock and tray
      appState.showTray();
      if (process.platform === 'darwin') {
        app.dock.show();
      }
    }
    // Pre-create settings window in background for faster first open
    appState.settingsWindowHelper.preloadWindow()

    // Initialize CalendarManager
    try {
      const calMgr = googleCalendar();

      calMgr.on('start', (event: any) => {
        console.log('[Main] Start meeting requested from calendar notification', event);
        appState.centerAndShowWindow();
        appState.startMeeting({
          title: event.title,
          calendarEventId: event.id,
          source: 'calendar'
        });
      });

      calMgr.on('open', () => {
        appState.centerAndShowWindow();
      });

      console.log('[Main] Calendar ready');
    } catch (e) {
      console.error('[Main] Failed to start the calendar:', e);
    }

    // Recover unprocessed meetings (persistence check)
    appState.getIntelligenceManager().recoverUnprocessedMeetings().catch(err => {
      console.error('[Main] Failed to recover unprocessed meetings:', err);
    });


    // Note: We do NOT force dock show here anymore, respecting stealth mode.
  })

  app.on("activate", () => {
    console.log("App activated")
    if (process.platform === 'darwin') {
      if (!appState.getUndetectable()) {
        app.dock.show();
      }
    }
    
    // If no window exists, create it
    if (appState.getMainWindow() === null) {
      appState.createWindow()
    } else {
      // If the window exists but is hidden, clicking the dock icon should restore it
      if (!appState.isVisible()) {
        appState.toggleMainWindow();
      }
    }
  })

  // Quit when all windows are closed, except on macOS
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit()
    }
  })

  // Scrub API keys from memory on quit to minimize exposure window
  app.on("before-quit", () => {
    console.log("App is quitting, cleaning up resources...");
    // Kill Ollama if we started it
    stopOllama();

    try {
      savedKeys().forget();
      appState.processingHelper.getLLMHelper().scrubKeys();
      console.log('[Main] Credentials scrubbed from memory on quit');
    } catch (e) {
      console.error('[Main] Failed to scrub credentials on quit:', e);
    }
  })



  // app.dock?.hide() // REMOVED: User wants Dock icon visible
  app.commandLine.appendSwitch("disable-background-timer-throttling")
}

// Start the application
initializeApp().catch(console.error)
