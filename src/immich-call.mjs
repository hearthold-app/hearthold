// Requests of the box to its own Immich, to prepare it: the account, the keys, the import of photos.
import { tr } from './lang.mjs';

/** `timeout` in milliseconds; none: as long as it takes, for the first start of a slow machine. */
export function immichCall({ url, fetchImpl, timeout }) {
  const api = url.replace(/\/+$/, '') + '/api';
  return async (method, where, { body, auth } = {}) => {
    const r = await fetchImpl(api + where, { method, redirect: 'error', body: body && JSON.stringify(body), ...(timeout && { signal: AbortSignal.timeout(timeout) }),
      headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }), ...auth } }).catch(() => { throw new Error(tr('Immich does not answer')); });
    return { status: r.status, ok: r.ok, body: await r.json().catch(() => ({})) };
  };
}
export const must = (r, what) => { if (!r.ok) throw new Error(tr('Immich: %s (HTTP %s)', what, r.status)); return r.body; };
export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
