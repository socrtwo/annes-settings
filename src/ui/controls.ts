// Draws the control for a setting and calls commit() with the new raw value.
// Switches, radio buttons, drop-downs, checkboxes and preset buttons apply at once; sliders apply when
// released; typed values (numbers, text, lists) apply with the Apply button or Enter.
import type { Entry } from '../core/types';
import { controlFor, displayValue, flagsOf, formatDuration, formatNumber, splitList, validate, type Control, type Option } from '../core/controls';
import { h } from './dom';

export type Commit = (value: string | null) => Promise<void>;

let uid = 0;
const nextId = (p: string) => `${p}-${++uid}`;

function applyRow(input: HTMLInputElement | HTMLTextAreaElement, c: Control, commit: Commit, read: () => string = () => input.value) {
  const msg = h('div.ctl-msg', { role: 'alert' });
  const apply = async () => {
    const v = read();
    const problem = validate(c, v);
    msg.textContent = problem ?? '';
    if (!problem) await commit(v);
  };
  input.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key === 'Enter' && !(input instanceof HTMLTextAreaElement && !(ev as KeyboardEvent).ctrlKey)) { ev.preventDefault(); void apply(); }
  });
  return { button: h('button.primary', { type: 'button', onclick: apply }, 'Apply'), msg };
}

const sameNumber = (a: string, b: string | null) => b !== null && a !== '' && b !== '' && Number.isFinite(+a) && Number.isFinite(+b.replace(/f$/i, '')) && +a === +b.replace(/f$/i, '');

function optionMatch(options: Option[], v: string | null) {
  return options.find((o) => o.value === v) ?? options.find((o) => sameNumber(o.value, v));
}

function selectBox(options: Option[], value: string | null, commit: Commit, label: string, compact = false) {
  const sel = h('select', { 'aria-label': label, class: compact ? 'ctl-select compact' : 'ctl-select' }) as HTMLSelectElement;
  const match = optionMatch(options, value);
  if (!match) sel.append(h('option', { value: '\u0000current', selected: true }, value === null ? 'Not set' : `${value} (other)`));
  for (const o of options) sel.append(h('option', { value: o.value, selected: o === match }, o.label));
  sel.addEventListener('change', () => { if (sel.value !== '\u0000current') void commit(sel.value); });
  sel.addEventListener('click', (ev) => ev.stopPropagation());
  return sel;
}

/** The full control for the details pane. */
export function renderControl(e: Entry, commit: Commit, disabled = false): HTMLElement {
  const c = controlFor(e);
  const v = e.present ? e.value : null;
  const label = e.key;
  let body: HTMLElement;
  switch (c.kind) {
    case 'switch': {
      const on = v === c.on;
      const odd = v !== null && v !== c.on && v !== c.off;
      const box = h('input', { type: 'checkbox', role: 'switch', checked: on, 'aria-label': label, disabled }) as HTMLInputElement;
      box.indeterminate = odd;
      box.addEventListener('change', () => void commit(box.checked ? c.on : c.off));
      body = h('label.switch',
        box, h('span.track', h('span.thumb')),
        h('span.switch-text', odd ? `Other value: ${v}` : on ? (c.onLabel ?? 'On') : v === null ? `${c.offLabel ?? 'Off'} (not set)` : (c.offLabel ?? 'Off')));
      break;
    }
    case 'choice': {
      if (c.style === 'radio') {
        const name = nextId('r');
        const match = optionMatch(c.options, v);
        body = h('fieldset.radios', { disabled },
          h('legend.sr', label),
          c.options.map((o) => {
            const r = h('input', { type: 'radio', name, value: o.value, checked: o === match }) as HTMLInputElement;
            r.addEventListener('change', () => { if (r.checked) void commit(o.value); });
            return h('label.radio', r, h('span', o.label), o.label !== o.value ? h('span.muted.small', ` ${o.value}`) : null);
          }),
          !match && v !== null ? h('p.muted', `Current value ${v} is not one of these.`) : null);
      } else {
        const sel = selectBox(c.options, v, commit, label);
        sel.disabled = disabled;
        body = h('div', sel);
      }
      break;
    }
    case 'slider': {
      const cur = v !== null && Number.isFinite(parseFloat(v)) ? parseFloat(v) : c.min;
      const out = h('output.ctl-out', fmt(cur));
      const range = h('input', { type: 'range', min: c.min, max: c.max, step: c.step, value: cur, 'aria-label': label, disabled }) as HTMLInputElement;
      const box = h('input', { type: 'number', min: c.min, max: c.max, step: c.step, value: v === null ? '' : v.replace(/f$/i, ''), 'aria-label': `${label} value`, class: 'ctl-num', disabled }) as HTMLInputElement;
      range.addEventListener('input', () => { out.textContent = fmt(+range.value); box.value = range.value; });
      range.addEventListener('change', () => void commit(formatNumber(+range.value, c.integer, v)));
      const ar = applyRow(box, c, commit, () => formatNumber(+box.value, c.integer, v));
      body = h('div.slider',
        h('div.slider-row', h('span.muted.small', fmt(c.min)), range, h('span.muted.small', fmt(c.max))),
        h('div.slider-row', out, box, ar.button), ar.msg);
      function fmt(n: number) { return c.kind === 'slider' ? `${c.integer ? Math.round(n) : +n.toFixed(2)}${c.unit ? (c.unit === '%' || c.unit === '×' ? c.unit : ' ' + c.unit) : ''}` : String(n); }
      break;
    }
    case 'number': {
      const box = h('input', { type: 'number', step: c.step, min: c.min, max: c.max, value: v === null ? '' : v.replace(/f$/i, ''), 'aria-label': label, class: 'ctl-num', disabled }) as HTMLInputElement;
      const bump = (d: number) => {
        const n = (Number.isFinite(+box.value) && box.value !== '' ? +box.value : 0) + d;
        const clamped = Math.min(c.max ?? Infinity, Math.max(c.min ?? -Infinity, n));
        void commit(formatNumber(clamped, c.integer, v));
      };
      const ar = applyRow(box, c, commit, () => formatNumber(+box.value, c.integer, v));
      body = h('div',
        h('div.stepper', h('button', { type: 'button', 'aria-label': 'Decrease', onclick: () => bump(-c.step), disabled }, '−'), box, h('button', { type: 'button', 'aria-label': 'Increase', onclick: () => bump(c.step), disabled }, '+'), c.unit ? h('span.muted', c.unit) : null, ar.button),
        c.presets ? h('div.presets', c.presets.map((p) => h('button', { type: 'button', class: sameNumber(p.value, v) ? 'preset on' : 'preset', onclick: () => commit(p.value), disabled }, p.label))) : null,
        c.min !== undefined || c.max !== undefined ? h('p.muted.small', `Allowed: ${c.min ?? '…'} to ${c.max ?? '…'}`) : null,
        ar.msg);
      break;
    }
    case 'duration': {
      const cur = v !== null && /^-?\d+$/.test(v) ? +v : null;
      const box = h('input', { type: 'number', step: 1, value: cur ?? '', 'aria-label': `${label} in ${c.unit}`, class: 'ctl-num', disabled }) as HTMLInputElement;
      const ar = applyRow(box, c, commit);
      body = h('div',
        h('div.presets', c.presets.map((p) => h('button', { type: 'button', class: p === cur ? 'preset on' : 'preset', onclick: () => commit(String(p)), disabled }, formatDuration(p, c.unit)))),
        h('div.stepper', box, h('span.muted', c.unit === 'min' ? 'minutes' : c.unit === 's' ? 'seconds' : 'milliseconds'), ar.button),
        cur !== null ? h('p.muted.small', `Now: ${formatDuration(cur, c.unit)}`) : null,
        ar.msg);
      break;
    }
    case 'flags': {
      const n = flagsOf(v);
      body = h('fieldset.checks', { disabled }, h('legend.sr', label), c.options.map((o) => {
        const cb = h('input', { type: 'checkbox', checked: !!(n & o.bit) }) as HTMLInputElement;
        cb.addEventListener('change', () => void commit(String(cb.checked ? flagsOf(v) | o.bit : flagsOf(v) & ~o.bit)));
        return h('label.check', cb, h('span', o.label));
      }));
      break;
    }
    case 'multi': {
      const items = new Set(splitList(v, c.sep));
      body = h('fieldset.checks', { disabled }, h('legend.sr', label), c.options.map((o) => {
        const cb = h('input', { type: 'checkbox', checked: items.has(o.value) }) as HTMLInputElement;
        cb.addEventListener('change', () => {
          const next = new Set(splitList(v, c.sep));
          if (cb.checked) next.add(o.value); else next.delete(o.value);
          void commit(c.options.map((x) => x.value).filter((x) => next.has(x)).join(c.sep));
        });
        return h('label.check', cb, h('span', o.label));
      }));
      break;
    }
    case 'list': {
      const items = splitList(v, c.sep);
      const add = h('input', { type: 'text', placeholder: c.item === 'package' ? 'com.example.app' : c.item === 'component' ? 'com.example/.MyService' : 'new item', 'aria-label': 'Item to add', disabled }) as HTMLInputElement;
      const doAdd = () => { const x = add.value.trim(); if (x && !items.includes(x)) void commit([...items, x].join(c.sep)); };
      add.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); doAdd(); } });
      body = h('div',
        items.length ? h('ul.chiplist', items.map((it, i) => h('li.chipitem', h('span.mono', it),
          h('button', { type: 'button', 'aria-label': `Move ${it} up`, disabled: disabled || i === 0, onclick: () => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; void commit(n.join(c.sep)); } }, '↑'),
          h('button', { type: 'button', 'aria-label': `Remove ${it}`, disabled, onclick: () => commit(items.filter((_, j) => j !== i).join(c.sep)) }, '×')))) : h('p.muted', 'Empty.'),
        h('div.stepper', add, h('button.primary', { type: 'button', onclick: doAdd, disabled }, 'Add')),
        h('p.muted.small', `Stored as one value separated by "${c.sep}".`));
      break;
    }
    case 'text': {
      const multiline = c.format === 'json' || (v ?? '').length > 80;
      const input = (multiline
        ? h('textarea', { rows: 4, 'aria-label': label, disabled }, v ?? '')
        : h('input', { type: 'text', value: v ?? '', 'aria-label': label, disabled, autocapitalize: 'off', spellcheck: false })) as HTMLInputElement;
      if (multiline) (input as unknown as HTMLTextAreaElement).value = v ?? '';
      const ar = applyRow(input, c, commit);
      let picker: HTMLElement | null = null;
      if (c.format === 'color' && /^#[0-9a-f]{6}/i.test(v ?? '#000000')) {
        const col = h('input', { type: 'color', value: (v ?? '#000000').slice(0, 7), 'aria-label': 'Pick a color', disabled }) as HTMLInputElement;
        col.addEventListener('change', () => { input.value = col.value + (v && v.length === 9 ? v.slice(7) : ''); void commit(input.value); });
        picker = col;
      }
      body = h('div', h('div.stepper.grow', picker, input, ar.button),
        c.format ? h('p.muted.small', { package: 'A package name.', component: 'A component: package/class.', uri: 'A URI.', ip: 'An IP address.', locale: 'A language tag such as en-US.', json: 'JSON. Ctrl+Enter applies.', color: 'A color.', hostname: 'A host name.' }[c.format]) : null,
        ar.msg);
      break;
    }
  }
  const src = { curated: 'Control chosen for this setting', android: 'Values from Android\'s own rules for this setting', guess: 'Control guessed from the current value' }[c.source];
  return h('div.control', { class: `control kind-${c.kind}`, title: src }, body, h('p.ctl-src', src));
}

/** A compact control for a list row (switches and drop-downs), or null. */
export function renderInline(e: Entry, commit: Commit, disabled = false): HTMLElement | null {
  if (!e.present || e.unreadable) return null;
  const c = controlFor(e);
  const v = e.present ? e.value : null;
  if (c.kind === 'switch' && (v === null || v === c.on || v === c.off)) {
    const box = h('input', { type: 'checkbox', role: 'switch', checked: v === c.on, disabled, 'aria-label': `${e.key}: ${displayValue(e, c)}` }) as HTMLInputElement;
    box.addEventListener('click', (ev) => ev.stopPropagation());
    box.addEventListener('change', () => void commit(box.checked ? c.on : c.off));
    return h('label.switch.small', { onclick: (ev: Event) => ev.stopPropagation() }, box, h('span.track', h('span.thumb')));
  }
  if (c.kind === 'choice' || (c.kind === 'duration' && v !== null && c.presets.includes(+v))) {
    const options = c.kind === 'choice' ? c.options : c.presets.map((p) => ({ value: String(p), label: formatDuration(p, c.unit) }));
    const sel = selectBox(options, v, commit, e.key, true);
    sel.disabled = disabled;
    return sel;
  }
  return null;
}

/** A row of a settings page: title, explanation, and a switch on the right. */
export function switchRow(label: string, explanation: string, checked: boolean, onchange: (on: boolean) => void | Promise<void>, disabled = false): HTMLElement {
  const box = h('input', { type: 'checkbox', role: 'switch', checked, disabled, 'aria-label': label }) as HTMLInputElement;
  box.addEventListener('change', () => void onchange(box.checked));
  return h('label.frow.setrow', { class: `frow setrow${disabled ? ' absent' : ''}` },
    h('div.ftext', h('div.fname', label), h('div.fexp', explanation)),
    h('div.fctl', h('span.switch.small', box, h('span.track', h('span.thumb')))));
}

/** A row with a status and an action button. */
export function actionRow(label: string, status: string, explanation: string, actions: HTMLElement[]): HTMLElement {
  return h('div.frow.setrow', h('div.ftext', h('div.fname', label), h('div.fsum', status), h('div.fexp', explanation)), actions.length ? h('div.fctl.col', actions) : null);
}
