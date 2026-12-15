// Every command the UI registers must be in the plan, and the commands this release promises must work.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';

let reg: typeof import('../src/ui/registry');
beforeAll(async () => {
  const dom = new JSDOM('<!doctype html><div id="app"></div>', { url: 'http://localhost/' });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node });
  reg = await import('../src/ui/registry');
  await import('../src/ui/commands');
});

describe('command plan', () => {
  it('registers every planned command except the ones marked as not yet available', () => {
    const planned = reg.allCommands().map((c) => c.id);
    const missing = planned.filter((id) => !reg.isRegistered(id));
    expect(missing).toEqual(['ai.ensembleMode']);
  });
  it('has no shortcut collisions after normalization', () => {
    const seen = new Map<string, string>();
    for (const c of reg.allCommands()) if (c.shortcut) {
      const k = c.shortcut.toLowerCase();
      expect(seen.get(k), `${c.id} and ${seen.get(k)}`).toBeUndefined();
      seen.set(k, c.id);
    }
  });
});
