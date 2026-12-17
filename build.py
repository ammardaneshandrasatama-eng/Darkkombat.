#!/usr/bin/env python3
"""Usage: python3 build.py wss://your-server.example.com
Creates dist/dark-kombat-itch.zip (itch.io) and dist/android-www/ (Play Store / Capacitor) with your server URL baked in."""
import sys,os,shutil,zipfile
url=sys.argv[1] if len(sys.argv)>1 else ''
here=os.path.dirname(os.path.abspath(__file__));src=os.path.join(here,'public');out=os.path.join(here,'dist')
shutil.rmtree(out,ignore_errors=True);os.makedirs(out)
html=open(os.path.join(src,'index.html'),encoding='utf8').read()
assert "const SERVER_URL='';" in html
html=html.replace("const SERVER_URL='';","const SERVER_URL='%s';"%url)
for d in('itch','android-www'):
    shutil.copytree(src,os.path.join(out,d));open(os.path.join(out,d,'index.html'),'w',encoding='utf8').write(html)
os.remove(os.path.join(out,'itch','sw.js'))
with zipfile.ZipFile(os.path.join(out,'dark-kombat-itch.zip'),'w',zipfile.ZIP_DEFLATED) as z:
    for r,_,fs in os.walk(os.path.join(out,'itch')):
        for f in fs:
            p=os.path.join(r,f);z.write(p,os.path.relpath(p,os.path.join(out,'itch')))
print('server URL:',url or '(empty: offline/bot only)');print('itch zip:',os.path.join(out,'dark-kombat-itch.zip'));print('android www:',os.path.join(out,'android-www'))
