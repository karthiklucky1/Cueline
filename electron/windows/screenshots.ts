// Screenshots the person takes for a question. Eagle's own windows are out of the way meanwhile.

import { nativeImage } from 'electron';
import type { Screenshot } from '../api';
import { captureArea, captureDisplay, type ChatArea } from '../autodetect/ChatAreaWatcher';
import { pickArea } from './pickArea';
import type { Windows } from './Windows';

/** Hidden windows can stay in the picture for a moment. */
const GONE_MS = 200;
const PREVIEW_WIDTH = 420;

const gone = () => new Promise(resolve => setTimeout(resolve, GONE_MS));

/** A small copy of a picture, for the page. */
export function preview(file: string): string | undefined {
    const image = nativeImage.createFromPath(file);
    if (image.isEmpty()) return undefined;
    return image.resize({ width: Math.min(PREVIEW_WIDTH, image.getSize().width) }).toDataURL();
}

function result(file: string | null): Screenshot {
    const small = file && preview(file);
    if (!small) {
        throw new Error(process.platform === 'darwin'
            ? 'No picture came back. Allow Eagle in System Settings, Privacy & Security, Screen & System Audio Recording.'
            : 'No picture came back.');
    }
    return { path: file!, preview: small };
}

/** One area, or the whole screen that the mouse is on. */
export const takeNow = (windows: Windows, area: ChatArea | null): Promise<Screenshot> => windows.outOfTheWay(async () => {
    await gone();
    return result(await (area ? captureArea(area, 'chat') : captureDisplay()));
});

export const takeWhole = (windows: Windows): Promise<Screenshot> => takeNow(windows, null);

/** A part of the screen, or null when the person changed their mind. */
export const takePart = (windows: Windows, hidden: boolean): Promise<Screenshot | null> => windows.outOfTheWay(async () => {
    const area = await pickArea('screenshot', hidden);
    if (!area) return null;
    await gone();
    return result(await captureArea(area));
});
