// The reading of an export, away from the server: an archive made to exhaust a machine stops this thread, not Hearthold.
import { parentPort, workerData } from 'node:worker_threads';
import { importExport } from './import.mjs';
import { ImportError } from './importer.mjs';

const SUBJECTS = { calendars: importExport }; // one line for each next subject: photos, papers, passwords, subscriptions
const { subject, buf, ...task } = workerData;
try {
  const result = await SUBJECTS[subject]({ ...task, buf: Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength), progress: (p) => parentPort.postMessage({ progress: p }) });
  parentPort.postMessage({ result });
} catch (e) { parentPort.postMessage(e instanceof ImportError ? { refused: { code: e.code, value: e.value } } : { failed: e.message }); }
