// A fake Google Sheet + the real backend/Code.gs, run in Node. Shared by the backend and live-app tests.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const CODE = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend', 'Code.gs'), 'utf8');

/* ---- a small stand-in for SpreadsheetApp: cells hold strings, like a sheet formatted as plain text ---- */
class FakeSheet {
  constructor(name) { this.name = name; this.rows = []; }
  getLastRow() { return this.rows.length; }
  getMaxRows() { return 1000; }
  setFrozenRows() {}
  appendRow(values) { this.rows.push(values.map(String)); }
  deleteRow(r) { this.rows.splice(r - 1, 1); }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    const range = {
      setNumberFormat() { return range; },
      setFontWeight() { return range; },
      setValue(v) { while (sh.rows.length < r) sh.rows.push([]); sh.rows[r - 1][c - 1] = String(v); return range; },
      setValues(vals) { vals.forEach((row, i) => row.forEach((v, j) => { while (sh.rows.length < r + i) sh.rows.push([]); sh.rows[r - 1 + i][c - 1 + j] = String(v); })); return range; },
      getValues() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (sh.rows[r - 1 + i] || [])[c - 1 + j] ?? '')); },
    };
    return range;
  }
}
export function makeBackend() {
  const sheets = {};
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new FakeSheet(n)),
  };
  const ctx = {
    SpreadsheetApp: { getActive: () => ss },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => 'Asia/Kuala_Lumpur' },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType() { return { content: s }; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, s) => [...crypto.createHash('sha256').update(s, 'utf8').digest()].map(b => (b > 127 ? b - 256 : b)), // Java-style signed bytes
      getUuid: () => crypto.randomUUID(),
      formatDate: d => d.toISOString().slice(0, 10),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  ctx.setup();
  const call = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).content);
  return { call, sheets, ctx };
}

