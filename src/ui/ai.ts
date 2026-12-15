// Optional AI help through the Claude API. The key stays on this device; values are sent only if allowed.
import type { Entry } from '../core/types';
import { entryId } from '../core/types';

const AI_KEY = 'annes-settings.ai';

export interface AiSettings { provider: 'anthropic'; apiKey: string; model: string; sendValues: boolean }
export interface AiTurn { time: number; command: string; prompt: string; answer: string; error?: string }

export const ai = {
  settings: load(),
  history: [] as AiTurn[],
  controller: null as AbortController | null,
  get ready() { return !!this.settings.apiKey; },
  save(s: AiSettings) { this.settings = s; try { localStorage.setItem(AI_KEY, JSON.stringify(s)); } catch { /* unavailable */ } },
  stop() { this.controller?.abort(); this.controller = null; },
};

function load(): AiSettings {
  const d: AiSettings = { provider: 'anthropic', apiKey: '', model: 'claude-sonnet-5-5', sendValues: false };
  try { return { ...d, ...JSON.parse(localStorage.getItem(AI_KEY) ?? '{}') }; } catch { return d; }
}

const SYSTEM = 'You explain Android system settings (the Settings.System, Settings.Secure and Settings.Global tables) to a technically fluent user. Be accurate and concise. If you are not sure what an undocumented key does, say so plainly instead of guessing. Mention any risk of changing the setting (lock-out, data loss, battery, security).';

export async function ask(command: string, prompt: string, maxTokens = 900): Promise<string> {
  if (!ai.ready) throw new Error('Set up AI first (AI ▸ AI Setup).');
  ai.stop();
  const ctl = new AbortController();
  ai.controller = ctl;
  const turn: AiTurn = { time: Date.now(), command, prompt, answer: '' };
  ai.history.push(turn);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': ai.settings.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: ai.settings.model, max_tokens: maxTokens, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message ?? `The AI service answered ${r.status}.`);
    turn.answer = (j.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim();
    return turn.answer;
  } catch (e) {
    turn.error = (e as Error).name === 'AbortError' ? 'Stopped' : (e as Error).message;
    throw e;
  } finally {
    if (ai.controller === ctl) ai.controller = null;
  }
}

export function describe(e: Entry, sendValue: boolean) {
  return [
    `Table: Settings.${e.ns[0].toUpperCase()}${e.ns.slice(1)}`,
    `Key: ${e.key}`,
    e.cat ? `Constant: ${e.cat.const}; added in API ${e.cat.since}${e.cat.hidden ? '; hidden (@hide)' : '; public SDK'}` : 'Not in the Android source (manufacturer, carrier or app key).',
    e.cat?.desc ? `Android source description: ${e.cat.desc}` : '',
    sendValue ? `Current value on the device: ${e.present ? e.value ?? 'null' : 'not set'}` : '',
  ].filter(Boolean).join('\n');
}

export function explainPrompt(e: Entry) {
  return `${describe(e, ai.settings.sendValues)}\n\nExplain what this setting does, its usual values, how to change it safely, and how to undo a change.`;
}

/** Local pre-selection of candidates, so only a short list of real keys is sent. */
export function candidates(entries: Entry[], want: string, n = 80): Entry[] {
  const words = want.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
  const scored = entries.map((e) => {
    const key = e.key.toLowerCase(), desc = (e.cat?.desc ?? '').toLowerCase();
    let s = 0;
    for (const w of words) {
      const stem = w.replace(/(ing|ed|es|s)$/, '');
      if (key.includes(stem)) s += 5;
      if (desc.includes(stem)) s += 2;
    }
    return { e, s: s + (e.present ? 1 : 0) };
  });
  return scored.filter((x) => x.s > 1).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.e);
}
const STOP = new Set(['the', 'and', 'for', 'want', 'make', 'turn', 'how', 'can', 'with', 'that', 'this', 'when', 'what', 'phone', 'device', 'setting', 'settings', 'android', 'off', 'from', 'into', 'more', 'less']);

export function findPrompt(want: string, cands: Entry[]) {
  return `The user wants: "${want}"\n\nCandidate settings on this device (table/key: description):\n` +
    cands.map((e) => `${entryId(e)}: ${(e.cat?.desc ?? '(undocumented)').slice(0, 220)}`).join('\n') +
    `\n\nAnswer with a JSON array only, best first, at most 8 items: [{"id":"table/key","why":"one sentence","value":"suggested value or null"}]. Use only ids from the list. If none fits, answer [].`;
}

/** Keeps only proposals whose id is a real candidate: the verification gate. */
export function parseFind(answer: string, cands: Entry[]): { entry: Entry; why: string; value: string | null }[] {
  const m = answer.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let arr: any[];
  try { arr = JSON.parse(m[0]); } catch { return []; }
  const byId = new Map(cands.map((e) => [entryId(e), e]));
  return arr.filter((x) => x && typeof x.id === 'string' && byId.has(x.id)).map((x) => ({ entry: byId.get(x.id)!, why: String(x.why ?? ''), value: x.value == null ? null : String(x.value) }));
}
