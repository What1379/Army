#!/usr/bin/env python3
"""Generates 3D models with the Meshy AI Text-to-3D API and saves them where the game loads them.

  python3 tools/meshy.py                     every model that isn't generated yet
  python3 tools/meshy.py tank tank.turret    just these
  python3 tools/meshy.py --list              show what's generated and what's left
  python3 tools/meshy.py --shrink            re-compress the textures of every saved .glb
  flags: --force (regenerate even if the .glb exists), --dry (print what would be sent, spend nothing)

The API key comes from MESHY_API_KEY or a line `MESHY_API_KEY=msy_...` in .env (gitignored).
Prompts live in meshy/prompts.json. GLBs go to public/models/<key>.glb and public/models/index.json
tells the game which ones exist. Task ids are saved in meshy/tasks.json so an interrupted run
resumes the same tasks instead of paying for them again.
"""
import json, os, shutil, ssl, struct, subprocess, sys, tempfile, time, threading, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PROMPTS = os.path.join(ROOT, 'meshy/prompts.json')
TASKS = os.path.join(ROOT, 'meshy/tasks.json')
OUT = os.path.join(ROOT, 'public/models')
INDEX = os.path.join(OUT, 'index.json')
API = 'https://api.meshy.ai/openapi/v2'
# Client-side placement fields copied into index.json (the rest of an entry only matters for generation).
PLACE = ['rotY', 'fit', 'scale', 'y', 'tint', 'replace']
NOT_SENT = PLACE + ['rig']
CONCURRENCY = 3
TEXTURE_SIZE = 1024  # Meshy sends 2K PNGs (~10 MB a model); 1K JPEGs keep it around 1 MB
lock = threading.Lock()
# python.org builds on macOS ship without CA certificates; fall back to the system bundle.
SSL = ssl.create_default_context()
if not SSL.get_ca_certs() and os.path.exists('/etc/ssl/cert.pem'): SSL = ssl.create_default_context(cafile='/etc/ssl/cert.pem')


def read_json(f, d):
    try:
        with open(f) as fh: return json.load(fh)
    except (OSError, ValueError): return d


def write_json(f, v):
    with open(f, 'w') as fh: fh.write(json.dumps(v, indent=2) + '\n')


def log(*a):
    with lock: print(*a, flush=True)


args = sys.argv[1:]
flags = {a for a in args if a.startswith('--')}
only = [a for a in args if not a.startswith('--')]
cfg = read_json(PROMPTS, {})
defaults, models = cfg.get('defaults', {}), cfg.get('models')
if not models: sys.exit(f'No models in {PROMPTS}')
for k in only:
    if k not in models: sys.exit(f'Unknown model "{k}". Keys are in meshy/prompts.json.')
os.makedirs(OUT, exist_ok=True)
tasks = read_json(TASKS, {})
glb = lambda k: os.path.join(OUT, k + '.glb')


def write_index():
    """index.json mirrors every .glb on disk plus its placement fields, so hand-copied GLBs work too."""
    index, nxt = read_json(INDEX, {'models': {}}), {'models': {}}
    for f in sorted(f for f in os.listdir(OUT) if f.endswith('.glb')):
        k = f[:-4]; prev = index['models'].get(k, {}); src = models.get(k, {})
        e = {'file': f}
        for p in PLACE:
            if p in prev: e[p] = prev[p]
            elif p in src: e[p] = src[p]
        # Rigged models: which clip plays for each role, by the Meshy library name it was baked from.
        if 'rig' in src: e['anims'] = {role: a[1] for role, a in src['rig']['animations'].items()}
        nxt['models'][k] = e
    write_json(INDEX, nxt)
    return nxt


def shrink(path):
    """Resize a GLB's textures to TEXTURE_SIZE JPEGs (macOS sips) and repack its binary chunk."""
    if not shutil.which('sips'): return
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); bin0 = 20 + jl + 8
    views = [b[bin0 + v.get('byteOffset', 0):bin0 + v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]
    with tempfile.TemporaryDirectory() as tmp:
        for i, img in enumerate(j.get('images', [])):
            src, dst = os.path.join(tmp, f'{i}.img'), os.path.join(tmp, f'{i}.jpg')
            with open(src, 'wb') as fh: fh.write(views[img['bufferView']])
            r = subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '85', '-Z', str(TEXTURE_SIZE), src, '--out', dst], capture_output=True)
            if r.returncode == 0 and os.path.getsize(dst) < len(views[img['bufferView']]):
                views[img['bufferView']] = open(dst, 'rb').read(); img['mimeType'] = 'image/jpeg'
    data = bytearray()
    for v, raw in zip(j['bufferViews'], views):
        data += b'\0' * (-len(data) % 4); v['byteOffset'] = len(data); v['byteLength'] = len(raw); data += raw
    data += b'\0' * (-len(data) % 4)
    j['buffers'] = [{'byteLength': len(data)}]
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(data)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(data), 0x004E4942) + bytes(data)
    with open(path + '.part', 'wb') as fh: fh.write(out)
    os.replace(path + '.part', path)


if '--shrink' in flags:
    for f in sorted(f for f in os.listdir(OUT) if f.endswith('.glb')):
        before = os.path.getsize(os.path.join(OUT, f)); shrink(os.path.join(OUT, f))
        print(f'{f}: {before / 1e6:.1f} MB → {os.path.getsize(os.path.join(OUT, f)) / 1e6:.1f} MB')
    write_index(); sys.exit()

if '--list' in flags:
    have = write_index()['models']
    for k in models: print(('✓' if k in have else '…' if k in tasks else ' '), k)
    print(f'\n{len(have)}/{len(models)} generated.')
    sys.exit()


def load_key():
    if os.environ.get('MESHY_API_KEY'): return os.environ['MESHY_API_KEY'].strip()
    try:
        with open(os.path.join(ROOT, '.env')) as fh:
            for line in fh:
                name, _, val = line.strip().partition('=')
                if name.strip() == 'MESHY_API_KEY': return val.strip().strip('"\'')
    except OSError: pass


KEY = load_key()
if not KEY and '--dry' not in flags:
    sys.exit('No API key. Put MESHY_API_KEY=msy_... in .env (keys: https://www.meshy.ai/developers/keys).')


def api(method, url, body=None):
    for attempt in range(7):
        req = urllib.request.Request(API + url, method=method, data=body and json.dumps(body).encode(),
                                     headers={'Authorization': f'Bearer {KEY}', 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60, context=SSL) as r:
                text = r.read().decode()
                return json.loads(text) if text else {}
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 6:
                time.sleep(float(e.headers.get('Retry-After') or 5)); continue
            raise RuntimeError(f'{method} {url} → {e.code} {e.read().decode()[:300]}')


def request_body(k):
    gen = {p: v for p, v in models[k].items() if p not in NOT_SENT}
    return {**defaults, **gen, 'should_texture': True, 'target_formats': ['glb'], 'origin_at': 'bottom'}


def stage(k, name, path, body):
    """Starts (or resumes) one Meshy task and waits for it. Task ids persist in meshy/tasks.json."""
    key = k + (f'#{name}' if name else '')
    tid = tasks.get(key)
    if not tid:
        t = api('POST', path, body)
        tid = t.get('id') or t.get('result')
        with lock: tasks[key] = tid; write_json(TASKS, tasks)
        log(f'{key}: started task {tid}')
    else: log(f'{key}: resuming task {tid}')
    last = -1
    while True:
        t = api('GET', f'/tasks/{tid}')
        status = t.get('status')
        if status == 'SUCCEEDED': return {**t, 'id': tid, 'out': t.get('output') or t.get('result') or t}
        if status in ('FAILED', 'CANCELED', 'EXPIRED'):
            with lock: tasks.pop(key, None); write_json(TASKS, tasks)
            raise RuntimeError(f'{key}: {status} {json.dumps(t.get("task_error") or "")}')
        p = t.get('progress') or 0
        if p != last: log(f'{key}: {str(status).lower()} {p}%'); last = p
        time.sleep(8)


def generate(k):
    t = stage(k, '', '/text-to-3d', request_body(k))
    rig, credits = models[k].get('rig'), t.get('consumed_credits') or 0
    if rig:
        # Characters: auto-rig, then bake the library animations into one GLB (mesh + skeleton + clips).
        r = stage(k, 'rig', '/rigging', {'input_task_id': t['id'], 'height_meters': rig.get('height', 1.8)})
        a = stage(k, 'anim', '/animations', {'rig_task_id': r['id'], 'action_ids': [v[0] for v in rig['animations'].values()]})
        url = a['out'].get('animation_glb_url')
        credits += (r.get('consumed_credits') or 0) + (a.get('consumed_credits') or 0)
    else:
        url = (t['out'].get('model_urls') or t.get('model_urls') or {}).get('glb')
    if not url: raise RuntimeError(f'{k}: finished without a GLB')
    with urllib.request.urlopen(url, timeout=300, context=SSL) as r: data = r.read()
    with open(glb(k) + '.part', 'wb') as fh: fh.write(data)
    os.replace(glb(k) + '.part', glb(k))  # never leave a half-written .glb that looks finished
    shrink(glb(k))
    with lock:
        for key in (k, k + '#rig', k + '#anim'): tasks.pop(key, None)
        write_json(TASKS, tasks)
    log(f'{k}: saved public/models/{k}.glb ({os.path.getsize(glb(k)) / 1e6:.1f} MB, {credits} credits)')


todo = [k for k in (only or list(models)) if '--force' in flags or not os.path.exists(glb(k))]
if not todo:
    write_index(); print('Everything is generated. Use --force or name models to redo them.'); sys.exit()
if '--dry' in flags:
    for k in todo: print(k, json.dumps(request_body(k)))
    print(f'\n{len(todo)} model(s) would be generated.'); sys.exit()
if '--force' in flags:
    for k in todo:
        for key in (k, k + '#rig', k + '#anim'): tasks.pop(key, None)

print(f'Generating {len(todo)} model(s): {", ".join(todo)}', flush=True)
failed = []


def run(k):
    try:
        generate(k)
        with lock: write_index()
    except Exception as e:
        failed.append(k); log(e)


with ThreadPoolExecutor(CONCURRENCY) as ex: list(ex.map(run, todo))
write_index()
print(f'\nDone with {len(failed)} failure(s): {", ".join(failed)}' if failed else '\nDone.')
sys.exit(1 if failed else 0)
