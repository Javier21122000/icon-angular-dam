"""Run Chromium E2E via installed playwright-cli. Credentials stay out of logs/repo."""
import argparse, json, os, pathlib, re, subprocess, tempfile
p=argparse.ArgumentParser()
p.add_argument('--base',default='http://127.0.0.1:4200')
p.add_argument('--fixtures')
p.add_argument('--audit',action='store_true')
p.add_argument('--polish',action='store_true')
p.add_argument('--upload-safe',action='store_true')
p.add_argument('--manual-qa',action='store_true')
p.add_argument('--prefix',required=True)
p.add_argument('--output',required=True)
a=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
email=os.environ['ICON_DEMO_EMAIL'];password=os.environ['ICON_DEMO_PASSWORD']
output=pathlib.Path(a.output).resolve();output.mkdir(parents=True,exist_ok=True)
if not a.audit and not a.polish and not a.upload_safe and not a.fixtures:p.error('--fixtures is required for real API upload tests')
code=(root/'e2e'/('manual-qa.js' if a.manual_qa else 'upload-safe.js' if a.upload_safe else 'polish-ui.js' if a.polish else 'audit-ui.js' if a.audit else 'real-api.js')).read_text()
for key,value in {'BASE':a.base,'OUTPUT':str(output),'EMAIL':email,'PASSWORD':password,'PREFIX':a.prefix,'AXE':str(root/'node_modules/axe-core/axe.min.js'),'FIXTURE_ROOT':str(pathlib.Path(a.fixtures).resolve()) if a.fixtures else '', 'FILES':[str(x.resolve()) for x in sorted(pathlib.Path(a.fixtures).iterdir())] if a.fixtures else []}.items():
    code=code.replace('__'+key+'__',json.dumps(value))
code=code.strip().removesuffix(';')
with tempfile.TemporaryDirectory(prefix='icon-e2e-') as tmp:
    path=pathlib.Path(tmp)/'test.js';path.write_text(code);path.chmod(0o600)
    session='icon-e2e-real'
    try:
        opened=subprocess.run(['playwright-cli','-s='+session,'open',a.base+'/login'],cwd=tmp,capture_output=True,text=True,timeout=30)
        if opened.returncode: raise RuntimeError('Browser could not start')
        run=subprocess.run(['playwright-cli','-s='+session,'run-code','--filename='+str(path)],cwd=tmp,capture_output=True,text=True,timeout=480)
        raw=run.stdout+'\n'+run.stderr
        chunks=re.findall(r'### (Result|Error|Modal state)\n(.*?)(?=\n### |\Z)',raw,re.S)
        text='\n'.join('### '+kind+'\n'+body.strip() for kind,body in chunks)
        if not text: text='### Error\nNo structured result. Exit '+str(run.returncode)+'; sections: '+', '.join(re.findall(r'^### ([^\n]+)',raw,re.M))
        for secret in [email,password,json.dumps(email),json.dumps(password)]: text=text.replace(secret,'[REDACTED]')
        (output/('manual-qa-result.txt' if a.manual_qa else 'upload-safe-result.txt' if a.upload_safe else 'polish-result.txt' if a.polish else 'accessibility.txt' if a.audit else 'e2e-result.txt')).write_text(text)
        print(text)
        if a.audit or a.polish or a.upload_safe or a.manual_qa:
            try:
                data,_=json.JSONDecoder().raw_decode(text.split('### Result',1)[1].strip())
                if not isinstance(data,list) or any(item.get('violations') or item.get('incomplete') for item in data): raise SystemExit(1)
            except (ValueError,IndexError): raise SystemExit(1)
        elif '"result":"PASS"' not in text.replace(' ','').replace('\n',''): raise SystemExit(1)
    finally:
        subprocess.run(['playwright-cli','-s='+session,'close'],cwd=tmp,capture_output=True,timeout=15)
