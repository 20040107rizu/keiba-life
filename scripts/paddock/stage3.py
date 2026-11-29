import cv2,numpy as np,glob,json,os
R={0:(150,45,224,96),1:(155,45,231,94),2:(143,38,225,88),3:(153,37,236,96),4:(150,47,226,99),5:(178,50,242,94)}
FH=200
os.makedirs('sprites',exist_ok=True)
meta={}
prev=[]
for c in range(6):
    fs=sorted(glob.glob(f'loop_{c}/*.png'))
    ims=[cv2.imread(f,cv2.IMREAD_UNCHANGED) for f in fs]
    s=FH/ims[0].shape[0]
    ims=[cv2.resize(i,(int(round(i.shape[1]*s)),FH),interpolation=cv2.INTER_AREA) for i in ims]
    fw=ims[0].shape[1]
    x0,y0,x1,y1=[int(round(v*FH/240)) for v in R[c]]
    g0=cv2.cvtColor(ims[0][...,:3],cv2.COLOR_BGR2GRAY)
    tpl=g0[y0:y1,x0:x1]
    masks=[];texts=[]
    for j,im in enumerate(ims):
        g=cv2.cvtColor(im[...,:3],cv2.COLOR_BGR2GRAY)
        pad=12
        sx0,sy0=max(0,x0-pad),max(0,y0-pad)
        win=g[sy0:y1+pad,sx0:x1+pad]
        r=cv2.matchTemplate(win,tpl,cv2.TM_CCOEFF_NORMED)
        _,_,_,loc=cv2.minMaxLoc(r)
        dx,dy=loc[0]+sx0-x0,loc[1]+sy0-y0
        m=np.zeros((FH,fw),np.uint8)
        rx0,ry0,rx1,ry1=x0+dx,y0+dy,x1+dx,y1+dy
        b,gg,rr,a=[im[...,i].astype(int) for i in range(4)]
        mn=np.minimum(np.minimum(b,gg),rr); mx=np.maximum(np.maximum(b,gg),rr)
        white=((mn>150)&(mx-mn<45)&(a>200)).astype(np.uint8)
        m[ry0:ry1,rx0:rx1]=white[ry0:ry1,rx0:rx1]
        m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
        n,lab,st,cen=cv2.connectedComponentsWithStats(m)
        if n>1:
            big=max(range(1,n),key=lambda i:st[i,4])
            keep=[i for i in range(1,n) if st[i,4]>=40]
            mm=np.isin(lab,keep).astype(np.uint8)
            cx,cy=cen[big]; hh=st[big,3]
        else:
            mm=m; cx,cy,hh=(rx0+rx1)/2,(ry0+ry1)/2,ry1-ry0
        masks.append(cv2.GaussianBlur(mm.astype(np.float32),(3,3),0))
        texts.append([round(float(cx),1),round(float(cy),1),int(hh)])
    # 色合わせ（背景の曇天に合わせて、少し彩度とコントラストを落とす）
    graded=[]
    for im in ims:
        f=im[...,:3].astype(np.float32)
        l=f.mean(2,keepdims=True)
        f=l+(f-l)*0.9
        f=(f-128)*0.95+128+np.array([2,0,-2])  # BGR: やや暖色を抑える
        graded.append(np.dstack([np.clip(f,0,255),im[...,3]]).astype(np.uint8))
    cols=6; rows=(len(ims)+cols-1)//cols
    sheet=np.zeros((rows*FH,cols*fw,4),np.uint8); msheet=np.zeros((rows*FH,cols*fw,4),np.uint8)
    for j,(im,m) in enumerate(zip(graded,masks)):
        r_,c_=divmod(j,cols)
        sheet[r_*FH:(r_+1)*FH,c_*fw:(c_+1)*fw]=im
        msheet[r_*FH:(r_+1)*FH,c_*fw:(c_+1)*fw,:3]=255
        msheet[r_*FH:(r_+1)*FH,c_*fw:(c_+1)*fw,3]=(np.clip(m,0,1)*255).astype(np.uint8)
    cv2.imwrite(f'sprites/walk-{c}.png',sheet); cv2.imwrite(f'sprites/cloth-{c}.png',msheet)
    meta[c]=dict(w=fw,h=FH,count=len(ims),cols=cols,text=texts)
    # 確認用：中間フレームに赤でマスク
    for j in (0,len(ims)//2):
        im=graded[j].copy(); bgc=np.full(im.shape[:2]+(3,),(90,170,90),np.uint8); a=im[...,3:]/255
        o=(im[...,:3]*a+bgc*(1-a)).astype(np.uint8)
        o[masks[j]>0.5]=(0.4*o[masks[j]>0.5]+0.6*np.array([0,0,255])).astype(np.uint8)
        t=texts[j]; cv2.circle(o,(int(t[0]),int(t[1])),3,(255,255,0),-1)
        prev.append(o)
json.dump(meta,open('sprites/meta.json','w'))
W=max(p.shape[1] for p in prev)
prev=[cv2.copyMakeBorder(p,0,0,0,W-p.shape[1],cv2.BORDER_CONSTANT,value=(255,255,255)) for p in prev]
cv2.imwrite('cloth_check.png',np.vstack([np.hstack(prev[i:i+2]) for i in range(0,len(prev),2)]))
