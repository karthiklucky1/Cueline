import type { Api } from '../electron/api';

declare global {
    interface Window { electronAPI: Api }
}
