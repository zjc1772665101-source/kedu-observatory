"""Small fallback for sessions still showing the previous version's tools."""
import base64, hashlib, hmac, json, os, runpy, sys, time
from pathlib import Path

def main():
    os.chdir(Path(__file__).resolve().parent)
    req = json.loads(base64.b64decode(sys.argv[1], validate=True))
    if req['op'] not in ('status','post','period'):
        raise ValueError()
    m = runpy.run_path('patrol-clock.py')
    cfg = m['unseal'](Path('clock.sealed').read_bytes())
    secret = cfg['token']
    key = hmac.new(secret.encode(),('kedu/checkpoint/v1\nhttps://'+m['HOST']).encode(),'sha256').hexdigest()
    body = json.dumps(req,ensure_ascii=False,separators=(',',':')).encode()
    path = '/api/v1/work'
    at = str(int(time.time()))
    msg = '\n'.join(['POST',path,at,hashlib.sha256(body).hexdigest()])
    sig = hmac.new(key.encode(),msg.encode(),'sha256').hexdigest()
    print(json.dumps(m['send'](secret,path,body,at,sig),ensure_ascii=False))

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        sys.exit(str(error) if isinstance(error,RuntimeError) else '未能确认，请回读任务')
