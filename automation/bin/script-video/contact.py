import cv2,numpy as np,json,pathlib,sys
j=json.load(open(sys.argv[1]));out=pathlib.Path(sys.argv[2]);out.mkdir(exist_ok=True)
for off in range(0,len(j),12):
 rows=j[off:off+12];sheet=np.full((int(np.ceil(len(rows)/3))*550,900,3),24,np.uint8)
 for i,r in enumerate(rows):
  im=cv2.imread(r['file']);h,w=im.shape[:2];sc=min(280/w,500/h);im=cv2.resize(im,(int(w*sc),int(h*sc)));x=i%3*300+(300-im.shape[1])//2;y=i//3*550;sheet[y:y+im.shape[0],x:x+im.shape[1]]=im;cv2.putText(sheet,r['id'],(i%3*300+8,y+530),cv2.FONT_HERSHEY_SIMPLEX,.50,(255,255,255),1)
 cv2.imwrite(str(out/f'contact-{off//12:03d}.jpg'),sheet)
