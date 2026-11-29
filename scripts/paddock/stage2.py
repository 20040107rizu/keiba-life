import numpy as np, subprocess, json, cv2, os
W,H=960,540
S=json.load(open('stage1.json'))
def frames(path):
    raw=subprocess.run(['ffmpeg','-v','error','-i',path,'-vf',f'scale={W}:{H}','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(-1,H,W,3)
def keyed(f,bg,bgk):
    f=f.astype(np.float32)
    r,g,b=f[...,0],f[...,1],f[...,2]
    k=g-np.maximum(r,b)
    a=np.clip((0.55*bgk-k)/(0.35*bgk),0,1)
    # 縁の色：背景の緑を差し引いて元の色に戻す
    am=np.maximum(a,0.05)[...,None]
    c=(f-(1-am)*bg)/am
    c=np.clip(c,0,255)
    # 緑かぶり除去
    mx=np.maximum(c[...,0],c[...,2])
    c[...,1]=np.minimum(c[...,1],mx*1.02+4)
    a=cv2.erode(a,np.ones((2,2),np.uint8))
    a=cv2.GaussianBlur(a,(3,3),0)
    return np.dstack([c,a*255]).astype(np.uint8)
res={}
for c in range(6):
    F=frames(f'walk_{c}.mp4'); n=len(F)
    bg=np.array(S[str(c)]['bg'],np.float32); bgk=S[str(c)]['bgk']
    K=[keyed(f,bg,bgk) for f in F]
    al=np.array([k[...,3] for k in K]).astype(np.float32)/255
    # 体の位置（列ごとのアルファの和で前フレームとの横ずれを測る）
    cols=al[:, :int(H*0.62), :].sum(1)
    shift=[0.0]
    for i in range(1,n):
        a=cols[i-1]-cols[i-1].mean(); b=cols[i]-cols[i].mean()
        best=max(range(-12,13),key=lambda d: float((np.roll(b,d)*a).sum()))
        shift.append(shift[-1]+best)
    shift=np.array(shift)
    small=[cv2.resize(k,(W//4,H//4),interpolation=cv2.INTER_AREA).astype(np.float32) for k in K]
    best=None
    for P in range(26,50):
        for s in range(0,n-P):
            d=np.abs(np.roll(small[s+P],int(round((shift[s+P]-shift[s])/4)),axis=1)-small[s]).mean()
            if best is None or d<best[0]: best=(d,P,s)
    d,P,s=best
    print(c,'P',P,'s',s,'d',round(float(d),2),'drift',shift[s+P]-shift[s],flush=True)
    os.makedirs(f'loop_{c}',exist_ok=True)
    # 16fps に間引き、横ずれを補正
    count=int(round(P/1.5))
    out=[]
    for j in range(count):
        t=s+j*P/count
        i=int(round(t))
        corr=shift[i]-shift[s]-(shift[s+P]-shift[s])*(j/count)
        M=np.float32([[1,0,corr],[0,1,0]])
        fr=cv2.warpAffine(K[i],M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0))
        out.append(fr)
    A=np.array([o[...,3] for o in out]).max(0)
    ys,xs=np.where(A>20)
    x0,x1,y0,y1=xs.min()-6,xs.max()+6,ys.min()-6,ys.max()+4
    for j,o in enumerate(out):
        cv2.imwrite(f'loop_{c}/{j:02d}.png',cv2.cvtColor(o[y0:y1,x0:x1],cv2.COLOR_RGBA2BGRA))
    res[c]=dict(P=P,s=s,count=count,box=[int(x0),int(y0),int(x1),int(y1)],fps=count/(P/24))
json.dump(res,open('stage2.json','w'))
print(res)
