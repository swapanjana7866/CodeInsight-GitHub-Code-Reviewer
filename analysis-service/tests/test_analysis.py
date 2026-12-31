import os
from app import app
from analyzers.python_analyzer import analyze

def test_clean_python():
    result=analyze('clean.py','def add(a, b):\n    """Add two numbers."""\n    return a+b\n')
    assert not result['failed']
    assert result['metrics']['functions']==1
    assert result['metrics']['documentedFunctions']==1

def test_syntax_and_unused_import():
    assert any(x['ruleId']=='python/syntax' for x in analyze('bad.py','def broken(:\n pass')['findings'])
    assert any(x['ruleId']=='python/unused-import' for x in analyze('unused.py','import math\n')['findings'])

def test_secret_is_redacted():
    source='api_key = "synthetic_secret_value_12345"\n'
    result=analyze('secret.py',source)
    assert any(x['ruleId']=='security/potential-secret' for x in result['findings'])
    assert 'synthetic_secret_value_12345' not in str(result)

def test_flask_auth_and_limits(monkeypatch):
    monkeypatch.setenv('ANALYSIS_SERVICE_KEY','test-service-key')
    c=app.test_client()
    assert c.get('/health').json['authenticated'] is False
    assert c.get('/health',headers={'X-Service-Key':'wrong'}).status_code==401
    assert c.post('/api/analyze',json={'files':[]}).status_code==401
    key=os.getenv('ANALYSIS_SERVICE_KEY')
    headers={'X-Service-Key':key}
    assert c.get('/health',headers=headers).json['authenticated'] is True
    response = c.post('/api/analyze', json={'files': [{
        'path': 'a.PY',
        'content': 'raise RuntimeError("Static analyzers must never execute source")',
    }]}, headers=headers)
    assert response.status_code == 200
    assert not response.json['results'][0]['failed']
    assert c.post('/api/analyze',json={'files':[{'path':'../bad.py','content':'x=1'}]},headers=headers).status_code==400
    assert c.post('/api/analyze',json={'files':[{'path':'big.py','content':'a'*210000}]},headers=headers).status_code==413
