import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync('docs/kirothon-registro/Code.gs', 'utf8');
export function createScript(properties, fetch, clock = Date, saved = {}) {
  const tables = {};
  let locked = false;
  const lock = {
    tryLock() { return locked = true; },
    hasLock: () => locked,
    releaseLock() { locked = false; },
  };
  const db = {
    getSheetByName: name => tables[name],
    insertSheet(name) {
      const rows = saved[name] ?? [];
      return tables[name] = {
        rows,
        getLastRow: () => rows.length,
        appendRow: row => rows.push(Array.from(row)),
        getRange(start, col, count, width) {
          return {
            // Sheets interpreta el primer apóstrofo como escape al escribir.
            getValues: () => rows.slice(start - 1, start - 1 + count).map(row =>
              row.slice(col - 1, col - 1 + width).map(v => typeof v === 'string' ? v.replace(/^'/, '') : v)),
            setValues: ([row]) => rows[start - 1] = Array.from(row),
          };
        },
      };
    },
  };
  for (const name of Object.keys(saved)) db.insertSheet(name);
  const context = vm.createContext({
    Date: clock,
    SpreadsheetApp: { getActiveSpreadsheet: () => db, openById: () => db, flush() { assert.ok(locked); } },
    LockService: { getScriptLock: () => lock },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => properties[k], getProperties: () => properties,
    }) },
    UrlFetchApp: { fetch },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => text }) },
  });
  vm.runInContext(source, context);
  return { tables, doPost: contents => context.doPost({ postData: { contents } }), isLocked: () => locked };
}
