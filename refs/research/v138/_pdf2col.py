import re,subprocess,sys,html
PDF='/Users/hfyan/git/yuanmingyuan/out/v131/research/qichun-records.pdf'
def page_lines(p):
    out=subprocess.run(['pdftotext','-bbox','-f',str(p),'-l',str(p),PDF,'-'],
                       capture_output=True,text=True).stdout
    words=re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>',out,re.S)
    ws=[(float(a),float(b),float(c),float(d),html.unescape(e)) for a,b,c,d,e in words]
    if not ws: return []
    page_w=max(w[2] for w in ws)
    mid=page_w/2
    # cluster words into lines by yMin (tolerance)
    def build(sel):
        sel=sorted(sel,key=lambda w:(round(w[1]/6),w[0]))
        lines=[];cur=[];cy=None
        for w in sel:
            if cy is None or abs(w[1]-cy)<=6:
                cur.append(w); cy=w[1] if cy is None else cy
            else:
                lines.append(cur); cur=[w]; cy=w[1]
        if cur: lines.append(cur)
        res=[]
        for ln in lines:
            ln=sorted(ln,key=lambda w:w[0])
            res.append(''.join(w[4] for w in ln))
        return res
    left=build([w for w in ws if w[0]<mid])
    right=build([w for w in ws if w[0]>=mid])
    return left,right
for p in sys.argv[1:]:
    L,R=page_lines(int(p))
    print(f'===== PDF 第 {p} 页 · 左栏 =====')
    print('\n'.join(L))
    print(f'===== PDF 第 {p} 页 · 右栏 =====')
    print('\n'.join(R))
    print()
