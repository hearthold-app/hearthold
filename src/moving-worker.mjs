// The reading of an export, away from the server: an archive made to exhaust a machine stops this thread, not Hearthold.
import { parentPort, workerData } from 'node:worker_threads';
import { importExport, undoExport } from './import.mjs';
import { ImportError } from './importer.mjs';

const SUBJECTS = { calendars: { bring: importExport, undo: undoExport } }; // one line for each next subject: photos, papers, passwords, subscriptions
const { subject, buf, items, ...task } = workerData, tell = { progress: (p) => parentPort.postMessage({ progress: p }), added: (a) => parentPort.postMessage({ added: a }) };
try {
  const result = items ? await SUBJECTS[subject].undo({ ...task, ...tell, items }) : await SUBJECTS[subject].bring({ ...task, ...tell, buf: Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength) });
  parentPort.postMessage({ result });
} catch (e) { parentPort.postMessage(e instanceof ImportError ? { refused: { code: e.code, value: e.value } } : { failed: e.message }); }
