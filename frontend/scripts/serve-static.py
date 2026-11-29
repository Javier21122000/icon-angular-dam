"""Local smoke server for the production SPA. Optional API proxy is for local QA only."""
import argparse, http.server, pathlib, urllib.request, urllib.error
p=argparse.ArgumentParser()
p.add_argument('--root',default='dist/icon/browser');p.add_argument('--port',type=int,default=4300);p.add_argument('--api')
a=p.parse_args();root=pathlib.Path(a.root).resolve()
class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw): super().__init__(*args,directory=str(root),**kw)
    def do_GET(self):
        if a.api and self.path.startswith('/api/'):
            return self.proxy()
        path=root/self.path.split('?',1)[0].lstrip('/')
        if not path.exists() and not pathlib.Path(self.path.split('?',1)[0]).suffix:self.path='/index.html'
        super().do_GET()
    def do_POST(self): self.proxy() if a.api and self.path.startswith('/api/') else self.send_error(405)
    def do_PATCH(self): self.do_POST()
    def do_DELETE(self): self.do_POST()
    def proxy(self):
        body=self.rfile.read(int(self.headers.get('Content-Length','0'))) or None
        headers={k:v for k,v in self.headers.items() if k.lower() not in ['host','connection','origin','referer']}
        request=urllib.request.Request(a.api.rstrip('/')+self.path,data=body,headers=headers,method=self.command)
        try: response=urllib.request.urlopen(request,timeout=150)
        except urllib.error.HTTPError as error: response=error
        except urllib.error.URLError: return self.send_error(502)
        with response:
            data=response.read();self.send_response(response.status)
            for k,v in response.headers.items():
                if k.lower() not in ['connection','transfer-encoding','content-length']: self.send_header(k,v)
            self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def log_message(self,*args): pass # No signed URLs, credentials or query values in QA logs.
print(f'Static SPA: http://127.0.0.1:{a.port}',flush=True)
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()
