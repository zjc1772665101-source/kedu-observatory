"""User service. No task payload, cookie or visitor identity is needed."""
import base64, hashlib, hmac, http.client, json, os, sys, time
from pathlib import Path
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

HOST = os.environ.get('KEDU_SITE_HOST', 'your-kedu-site.example.chatgpt.site')
PATH = '/api/v1/patrol'

def unseal(sealed):
    private = serialization.load_pem_private_key(Path('transport.pem').read_bytes(), password=None)
    return json.loads(private.decrypt(base64.b64decode(sealed), padding.OAEP(
        mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)))

def send(token, path, body, at, signature):
    conn = http.client.HTTPSConnection(HOST, timeout=12)
    try:
        conn.request('POST', path, body, {'Content-Type': 'application/json',
            'OAI-Sites-Authorization': 'Bearer '+token, 'X-Observed-Seconds': at, 'X-Note-Signature': signature})
        res = conn.getresponse()
        if res.status != 200:
            raise RuntimeError('HTTP %d' % res.status)
        return json.loads(res.read(8192))
    finally:
        conn.close()

def tick(cfg):
    at = str(int(time.time()))
    msg = '\n'.join(['POST', PATH, at, hashlib.sha256(b'{}').hexdigest()])
    mac = hmac.new(cfg['key'].encode(),msg.encode(),'sha256').hexdigest()
    return send(cfg['token'], PATH, b'{}', at, mac)

def run():
    delay = 3
    last = None
    while True:
        try:
            cfg = unseal(Path('clock.sealed').read_bytes())
            result = tick(cfg)
            due = result['next']
            state = 'idle' if due is None else 'active'
            if state != last or result['checked']:
                print(state, 'checked', result['checked'], 'next', due, flush=True)
            last = state
            delay = 3
            # Only read the due index on idle wakeups. Every new interval is >=60s.
            time.sleep(45 if due is None else min(45, max(.5, due-time.time()+.12)))
        except Exception as error:
            name = str(error) if isinstance(error,RuntimeError) else type(error).__name__
            if name != last:
                print('clock unavailable', name, flush=True)
            last = name
            time.sleep(delay)
            delay = min(60,delay*2)

if __name__ == '__main__':
    run()
