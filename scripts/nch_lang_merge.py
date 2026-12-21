# Neon Chess: adds the game's strings to lang/*.json.
# python scripts/nch_lang_merge.py <folder with en.txt, de.txt ...>   (lines key=value; en.txt is made from strings.js)
# Keys already in a file are replaced in place; new keys go at the end. The files keep their formatting.
import json, os, re, sys
src = sys.argv[1]
root = os.path.join(os.path.dirname(__file__), '..', 'lang')
en = {}
for line in open(os.path.join(src, 'en.txt'), encoding='utf-8'):
    if '=' in line: k, v = line.rstrip('\n').split('=', 1); en[k] = v
for code in ['en', 'de', 'es', 'fr', 'hi', 'it', 'ja', 'ko', 'pt-br', 'ro', 'sv', 'zh']:
    vals = {}
    for line in open(os.path.join(src, code + '.txt'), encoding='utf-8'):
        if '=' in line: k, v = line.rstrip('\n').split('=', 1); vals[k] = v
    missing = [k for k in en if k not in vals]
    extra = [k for k in vals if k not in en]
    bad = [k for k in vals if k in en and set(re.findall(r'\{\w+\}', en[k])) != set(re.findall(r'\{\w+\}', vals[k]))]
    if missing or extra or bad: print(code, 'missing', missing, 'extra', extra, 'placeholders', bad)
    path = os.path.join(root, code + '.json')
    crlf = b'\r\n' in open(path, 'rb').read()
    text = open(path, encoding='utf-8').read()
    have = json.loads(text)
    add = []
    for k in en:
        v = vals.get(k, en[k])
        if k in have:
            text = re.sub(r'(\n\s*' + re.escape(json.dumps(k)) + r':\s*)"(?:[^"\\]|\\.)*"', lambda m: m.group(1) + json.dumps(v, ensure_ascii=False), text, count=1)
        else:
            add.append('  ' + json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False))
    if add:
        text = re.sub(r'\s*\}\s*$', '', text) + ',\n' + ',\n'.join(add) + '\n}\n'
    json.loads(text)
    open(path, 'w', encoding='utf-8', newline='\r\n' if crlf else '\n').write(text)
    print(code, 'added', len(add))
