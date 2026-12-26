// Settings screen calls for the resume and the job description.

import { dialog } from 'electron';
import { handle } from '../ipc';
import { ProfileStore } from './ProfileStore';

export function registerProfile(): void {
    const store = ProfileStore.getInstance();
    const kindOf = (kind: unknown) => (kind === 'jd' ? 'jd' : 'resume');

    handle('profileStatus', () => store.getStatus());
    handle('profileDetails', () => store.getProfileData());
    handle('profileUse', on => { store.setMode(!!on); return { success: true }; });
    handle('profileAddText', (kind, title, text) => store.addText(kind, title, text));
    handle('profileText', kind => store.textOf(kindOf(kind)));
    handle('profileRemove', kind => { store.remove(kindOf(kind)); return { success: true }; });
    handle('profileAddFile', async kind => {
        const { canceled, filePaths: [file] } = await dialog.showOpenDialog({
            properties: ['openFile'],
            filters: [{ name: 'Resume or job description', extensions: ['pdf', 'docx', 'txt', 'md'] }],
        });
        return canceled || !file ? { success: false, cancelled: true } : store.addFile(kindOf(kind), file);
    });
}
