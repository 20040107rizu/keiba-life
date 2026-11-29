# パドック素材 stage1：グリーンバックの歩行動画 walk_{毛色}.mp4（0〜5、生成動画・リポジトリ外）から背景色と歩様の周期を測る。stage2→stage3 の順に実行し、sprites/ を public/paddock/v2/ へ
import numpy as np, subprocess, json, sys
W,H=960,540
def frames(path):
    raw=subprocess.run(['ffmpeg','-v','error','-i',path,'-vf',f'scale={W}:{H}','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(-1,H,W,3)
def key(f):
    f=f.astype(np.float32)
    r,g,b=f[...,0],f[...,1],f[...,2]
    k=g-np.maximum(r,b)
    return k
out={}
for c in range(6):
    F=frames(f'walk_{c}.mp4')
    border=np.concatenate([F[:,:8].reshape(-1,3),F[:,-8:].reshape(-1,3),F[:,:,:8].reshape(-1,3),F[:,:,-8:].reshape(-1,3)])
    bg=np.median(border,0)
    bgk=bg[1]-max(bg[0],bg[2])
    A=[]
    for f in F:
        k=key(f)
        a=np.clip((0.5*bgk-k)/(0.3*bgk),0,1)
        A.append(a)
    A=np.array(A)
    m=(A>0.5)
    ys,xs=np.where(m.any(0))
    # loop period on downscaled masks
    small=A[:,::6,::6]
    n=len(small)
    best=None
    for P in range(16,48):
        d=np.mean([np.abs(small[i]-small[i+P]).mean() for i in range(n-P)])
        if best is None or d<best[1]: best=(P,d)
    P=best[0]
    starts=[(np.abs(small[s]-small[s+P]).mean(),s) for s in range(n-P)]
    starts.sort()
    out[c]=dict(n=n,bg=bg.tolist(),bgk=float(bgk),P=P,pd=float(best[1]),start=int(starts[0][1]),sd=float(starts[0][0]),bbox=[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())])
    np.save(f'alpha_{c}.npy',(A*255).astype(np.uint8))
    print(c,out[c],flush=True)
json.dump(out,open('stage1.json','w'))
