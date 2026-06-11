import http.server
import os
import socketserver

ROOT = "/Users/tstylin22/GROK_VOID_ATLAS"
PORT = int(os.environ.get("PORT", "8012"))

os.chdir(ROOT)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)


with socketserver.TCPServer(("", PORT), Handler) as httpd:
    print(f"serving {ROOT} on :{PORT}")
    httpd.serve_forever()
