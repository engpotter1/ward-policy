import base64, os, re, sys
BASE='/usr/share/fonts/opentype/urw-base35/'
FONTS={'disp':('Disp','P052-Roman.otf'),'body':('Body','NimbusSans-Regular.otf'),'mono':('Mono','NimbusMonoPS-Regular.otf')}
def face(fam, fname):
    b=base64.b64encode(open(BASE+fname,'rb').read()).decode()
    return "@font-face{font-family:'%s';font-style:normal;font-weight:400;src:url(data:font/otf;base64,%s) format('opentype');font-display:swap}"%(fam,b)
def strip_module(path):
    s=open(path,encoding='utf-8').read()
    s=re.sub(r'^import .*$', '', s, flags=re.M)
    s=re.sub(r'^export ', '', s, flags=re.M)
    return s
html=open('template.html',encoding='utf-8').read()
fonts="\n".join(face(*FONTS[k]) for k in FONTS)
code="\n".join(strip_module('src/'+f) for f in ['lexer.js','parser.js','check.js','compile.js'])
ui=open('src/ui.js',encoding='utf-8').read()
html=html.replace('/*@FONTS@*/',fonts).replace('/*@CODE@*/',code).replace('/*@UI@*/',ui)
open('ward.html','w',encoding='utf-8').write(html)
print('ward.html', round(os.path.getsize('ward.html')/1024),'KB')
