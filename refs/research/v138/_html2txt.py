import re,html,sys
def conv(src,dst):
    raw=open(src,'rb').read()
    for enc in ('utf-8','gb18030','gbk'):
        try:
            s=raw.decode(enc); break
        except Exception: continue
    else:
        s=raw.decode('utf-8','replace')
    s=re.sub(r'<!--.*?-->','',s,flags=re.S)
    s=re.sub(r'<(script|style)[^>]*>.*?</\1>','',s,flags=re.S|re.I)
    s=re.sub(r'<br\s*/?>','\n',s,flags=re.I)
    s=re.sub(r'</(p|div|tr|li|h[1-6]|table)>','\n',s,flags=re.I)
    s=re.sub(r'<[^>]+>','',s)
    s=html.unescape(s)
    s=re.sub(r'[ \t\xa0　]+',' ',s)
    s=re.sub(r'\n\s*\n+','\n',s)
    open(dst,'w',encoding='utf-8').write(s.strip()+'\n')
    return len(s)
for pair in sys.argv[1:]:
    a,b=pair.split('=',1)
    print(a,'->',b,conv(a,b),'chars')
