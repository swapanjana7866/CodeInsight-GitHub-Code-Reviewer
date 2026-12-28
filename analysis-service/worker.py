import json
import os
import sys
sys.path.insert(0,os.path.dirname(__file__))
from analyzers.python_analyzer import analyze

def main():
    payload=json.load(sys.stdin)
    results=[]
    for file in payload['files']:
        results.append(analyze(file['path'],file['content']))
    json.dump({'results':results},sys.stdout)
if __name__=='__main__':main()
