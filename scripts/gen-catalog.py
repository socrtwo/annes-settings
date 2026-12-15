#!/usr/bin/env python3
"""Builds the Anne's Settings key catalog from AOSP's android/provider/Settings.java.

For every Android release from 5.0 (API 21) on, it reads Settings.java, lists the setting keys declared in
Settings.System, Settings.Secure and Settings.Global, and records for each key: its namespace, constant name,
key string, description (from the source's documentation comment), whether it is part of the public SDK or
hidden, whether it is @Readable by ordinary apps on Android 12+, whether it is deprecated, the first API level
that declares it and, if it was removed, the last one.

Usage:
  python3 scripts/gen-catalog.py                 # fetch sources (cached in .cache/aosp) and write public/catalog.json
  python3 scripts/gen-catalog.py --check         # rebuild in memory and fail if public/catalog.json is out of date
  python3 scripts/gen-catalog.py --offline       # use only cached sources

The descriptions come from the Android Open Source Project, licensed under the Apache License 2.0; see NOTICE.
The scheduled workflow .github/workflows/catalog.yml runs this weekly so new Android releases reach the app
through its catalog update (Tools > Update Catalog) without a new app release.
"""
import argparse, json, os, re, sys, urllib.request, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, '.cache', 'aosp')
OUT = os.path.join(ROOT, 'public', 'catalog.json')
URL = 'https://raw.githubusercontent.com/aosp-mirror/platform_frameworks_base/{tag}/core/java/android/provider/Settings.java'
# Google's own server, used when the GitHub mirror lacks a tag; ?format=TEXT returns base64.
URL_GOOGLE = 'https://android.googlesource.com/platform/frameworks/base/+/refs/tags/{tag}/core/java/android/provider/Settings.java?format=TEXT'

# API level -> (AOSP tag, Android version name). Add a line when a new Android release is tagged.
RELEASES = [
    (21, 'android-5.0.0_r1', '5.0'), (22, 'android-5.1.0_r1', '5.1'), (23, 'android-6.0.0_r1', '6'),
    (24, 'android-7.0.0_r1', '7.0'), (25, 'android-7.1.0_r1', '7.1'), (26, 'android-8.0.0_r1', '8.0'),
    (27, 'android-8.1.0_r1', '8.1'), (28, 'android-9.0.0_r1', '9'), (29, 'android-10.0.0_r1', '10'),
    (30, 'android-11.0.0_r1', '11'), (31, 'android-12.0.0_r1', '12'), (32, 'android-12.1.0_r1', '12L'),
    (33, 'android-13.0.0_r1', '13'), (34, 'android-14.0.0_r1', '14'), (35, 'android-15.0.0_r1', '15'),
    (36, 'android-16.0.0_r1', '16'),
]
NAMESPACES = {'System': 'system', 'Secure': 'secure', 'Global': 'global'}
NOT_KEYS = re.compile(r'^(ACTION_|EXTRA_|AUTHORITY|CALL_METHOD|CONTENT_|SYS_PROP|ZEN_MODE_CONFIG_|NAME_EQ_|_ID$)')
KEY_VALUE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.:\-]*$')


def fetch(tag, offline):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, tag + '.java')
    if not os.path.exists(path):
        if offline:
            sys.exit(f'missing cached source for {tag} (run without --offline)')
        try:
            with urllib.request.urlopen(URL.format(tag=tag), timeout=60) as r:
                data = r.read()
        except Exception:
            import base64
            with urllib.request.urlopen(URL_GOOGLE.format(tag=tag), timeout=60) as r:
                data = base64.b64decode(r.read())
        with open(path, 'wb') as f:
            f.write(data)
    with open(path, encoding='utf-8', errors='replace') as f:
        return f.read()


def mask(src):
    """Returns src with comments and string contents replaced by spaces, so braces can be counted."""
    out, i, n = list(src), 0, len(src)
    while i < n:
        c = src[i]
        if src.startswith('//', i):
            j = src.find('\n', i)
            j = n if j < 0 else j
            for k in range(i, j): out[k] = ' '
            i = j
        elif src.startswith('/*', i):
            j = src.find('*/', i + 2)
            j = n if j < 0 else j + 2
            for k in range(i, j):
                if out[k] != '\n': out[k] = ' '
            i = j
        elif c == '"' or c == "'":
            j = i + 1
            while j < n and src[j] != c:
                j += 2 if src[j] == '\\' else 1
            for k in range(i + 1, min(j, n)): out[k] = ' '
            i = j + 1
        else:
            i += 1
    return ''.join(out)


def class_body(src, masked, name):
    m = re.search(r'public static final class ' + name + r' extends NameValueTable\s*\{', masked)
    if not m:
        return None
    start = m.end()
    depth, i = 1, start
    while depth and i < len(masked):
        if masked[i] == '{': depth += 1
        elif masked[i] == '}': depth -= 1
        i += 1
    return start, i - 1


DECL = re.compile(r'public\s+static\s+final\s+String\s+(\w+)\s*=\s*"([^"]*)"\s*;')


def clean_doc(doc):
    lines = []
    for line in doc.split('\n'):
        line = re.sub(r'^\s*/?\*+/?', '', line).rstrip()
        line = re.sub(r'\*/\s*$', '', line)
        lines.append(line.strip())
    text = ' '.join(l for l in lines if l)
    text = re.sub(r'\{@(?:link|linkplain|code|value)\s+([^}]*)\}', lambda m: m.group(1).split(' ')[-1] if ' ' in m.group(1).strip() and '#' in m.group(1) else m.group(1), text)
    text = re.sub(r'\{@\w+\s*([^}]*)\}', r'\1', text)
    text = re.sub(r'<[^>]+>', ' ', text)
    text = html.unescape(text)
    body = re.split(r'\s@(?=(?:hide|deprecated|see|removed|SystemApi|TestApi|param|return)\b)', ' ' + text, maxsplit=1)[0]
    deprecated = re.search(r'@deprecated\s+(.*?)(?=\s@\w+|$)', text)
    return re.sub(r'\s+', ' ', body).strip(), (re.sub(r'\s+', ' ', deprecated.group(1)).strip() if deprecated else None), ('@hide' in text)


def parse(src):
    masked = mask(src)
    result = {}
    for cls, ns in NAMESPACES.items():
        span = class_body(src, masked, cls)
        if not span:
            continue
        a, b = span
        # depth relative to the class body, so constants of nested classes are skipped
        depth_at, depth = [0] * (b - a + 1), 0
        for i in range(a, b):
            ch = masked[i]
            if ch == '{': depth += 1
            elif ch == '}': depth -= 1
            depth_at[i - a] = depth
        for m in DECL.finditer(masked, a, b):
            if depth_at[m.start() - a] != 0:
                continue
            const = m.group(1)
            key = src[m.start(2):m.end(2)]
            if NOT_KEYS.search(const) or not KEY_VALUE.match(key) or key.startswith('android.'):
                continue
            # documentation comment and annotations immediately before the declaration
            before = src[max(a, m.start() - 6000):m.start()]
            ann_m = re.search(r'((?:\s*@\w+(?:\.\w+)*(?:\([^)]*\))?)*)\s*$', before)
            annotations = ann_m.group(1) if ann_m else ''
            rest = before[:len(before) - len(annotations)] if annotations else before
            doc_m = re.search(r'/\*\*((?:(?!/\*\*).)*?)\*/\s*$', rest, re.S)
            desc, dep_note, hide_doc = clean_doc(doc_m.group(1)) if doc_m else ('', None, False)
            anns = set(re.findall(r'@(\w+)', annotations))
            entry = {
                'ns': ns, 'key': key, 'const': const, 'desc': desc,
                'hidden': hide_doc or 'hide' in anns or 'SystemApi' in anns or 'TestApi' in anns,
                'readable': 'Readable' in anns,
                'deprecated': ('Deprecated' in anns) or dep_note is not None,
            }
            if 'SystemApi' in anns: entry['systemApi'] = True
            if dep_note: entry['deprecatedNote'] = dep_note
            result[(ns, key)] = entry
    return result


def build(offline):
    catalog, first, last = {}, {}, {}
    for api, tag, version in RELEASES:
        parsed = parse(fetch(tag, offline))
        for k, e in parsed.items():
            first.setdefault(k, api)
            last[k] = api
            catalog[k] = e  # the newest declaration wins (descriptions improve over time)
    latest = RELEASES[-1][0]
    keys = []
    for k in sorted(catalog, key=lambda k: (k[0], k[1])):
        e = dict(catalog[k])
        e['since'] = first[k]
        if last[k] < latest:
            e['removedAfter'] = last[k]
        if not e['hidden']:
            e['readable'] = True  # public SDK keys are always readable
        keys.append({x: e[x] for x in ['ns', 'key', 'const', 'since', 'removedAfter', 'hidden', 'readable', 'deprecated', 'systemApi', 'deprecatedNote', 'desc'] if x in e and e[x] not in (False, None, '')})
    return {
        'format': 'annes-settings-catalog',
        'version': 1,
        'latestApi': latest,
        'releases': [{'api': api, 'tag': tag, 'android': v} for api, tag, v in RELEASES],
        'source': 'Android Open Source Project, frameworks/base/core/java/android/provider/Settings.java (Apache License 2.0)',
        'count': len(keys),
        'keys': keys,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--offline', action='store_true')
    a = ap.parse_args()
    cat = build(a.offline)
    text = json.dumps(cat, ensure_ascii=False, indent=0, separators=(',', ':')) + '\n'
    if a.check:
        if not os.path.exists(OUT) or open(OUT, encoding='utf-8').read() != text:
            sys.exit('public/catalog.json is out of date; run python3 scripts/gen-catalog.py')
        print('catalog up to date:', cat['count'], 'keys')
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(text)
    by = {}
    for k in cat['keys']:
        by[k['ns']] = by.get(k['ns'], 0) + 1
    print('wrote', OUT, cat['count'], 'keys', by)


if __name__ == '__main__':
    main()
