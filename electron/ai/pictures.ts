// Makes a screenshot small enough to send quickly, and large enough to read.

import fs from 'fs';
import sharp from 'sharp';
import type { Picture } from './request';

const LONGEST_SIDE = 1536;

export async function readPicture(file: string): Promise<Picture> {
    const original = await fs.promises.readFile(file);
    try {
        const small = await sharp(original)
            .resize(LONGEST_SIDE, LONGEST_SIDE, { fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 85 })
            .toBuffer();
        return { type: 'image/jpeg', base64: small.toString('base64') };
    } catch (error) {
        console.warn('[AI] The picture could not be made smaller:', error);
        return { type: 'image/png', base64: original.toString('base64') };
    }
}
