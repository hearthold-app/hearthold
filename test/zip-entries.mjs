import { zipOpen } from '../src/zip.mjs';

/** Names of the files of a ZIP buffer, for the tests alone. */
export const zipEntries = (buf) => zipOpen(buf).map((e) => e.name);
