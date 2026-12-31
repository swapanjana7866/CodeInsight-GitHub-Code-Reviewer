import hmac
import json
import os
import subprocess
import sys
from pathlib import Path
from threading import BoundedSemaphore
from flask import Flask, jsonify, request
from dotenv import load_dotenv

load_dotenv()
app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=6*1024*1024
slots=BoundedSemaphore(2)

def authenticated():
    expected=os.getenv('ANALYSIS_SERVICE_KEY','')
    provided=request.headers.get('X-Service-Key','')
    return bool(expected and hmac.compare_digest(provided.encode(),expected.encode()))

@app.get('/health')
def health():
    verified=authenticated()
    if 'X-Service-Key' in request.headers and not verified:
        return jsonify(error='Unauthorized service'),401
    return jsonify(status='ok',service='analysis',authenticated=verified)

@app.post('/api/analyze')
def analyze():
    if not authenticated():return jsonify(error='Unauthorized service'),401
    if not request.is_json:return jsonify(error='JSON body required'),415
    payload=request.get_json(silent=True)
    if not isinstance(payload,dict) or set(payload)!={'files'} or not isinstance(payload['files'],list) or len(payload['files'])>100:return jsonify(error='Invalid files payload'),400
    total=0
    for file in payload['files']:
        if not isinstance(file,dict) or set(file)!={'path','content'} or not isinstance(file['path'],str) or not isinstance(file['content'],str):return jsonify(error='Invalid file entry'),400
        if len(file['path'])>300 or not file['path'].lower().endswith('.py') or file['path'].startswith('/') or '..' in file['path'].split('/') or '\\' in file['path']:return jsonify(error='Invalid Python file path'),400
        size=len(file['content'].encode('utf-8'))
        if size>200*1024:return jsonify(error='File exceeds 200 KB'),413
        total+=size
        if total>5*1024*1024:return jsonify(error='Payload exceeds 5 MB'),413
    if not slots.acquire(blocking=False):return jsonify(error='Analysis service busy'),503
    try:
        worker=Path(__file__).with_name('worker.py')
        env={'PATH':os.environ.get('PATH',''),'SYSTEMROOT':os.environ.get('SYSTEMROOT',''),'PYTHONIOENCODING':'utf-8'}
        result=subprocess.run([sys.executable,'-I',str(worker)],input=json.dumps(payload),text=True,capture_output=True,timeout=20,env=env,cwd=str(worker.parent),check=False)
        if result.returncode!=0 or len(result.stdout)>8*1024*1024:return jsonify(error='Python analysis failed'),502
        return jsonify(json.loads(result.stdout))
    except subprocess.TimeoutExpired:return jsonify(error='Python analysis timed out'),504
    except (ValueError,RuntimeError):return jsonify(error='Python analysis failed'),502
    finally:slots.release()

@app.errorhandler(413)
def too_large(_error):return jsonify(error='Request exceeds size limit'),413

if __name__=='__main__':app.run(host='127.0.0.1',port=int(os.getenv('PORT','5001')))
