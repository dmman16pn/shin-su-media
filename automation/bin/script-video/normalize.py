import sys,json,pathlib
sys.path.insert(0,str(pathlib.Path.home()/'apps/tao-loi-thoai'))
from so_thanh_chu import doi_so_thanh_chu
j=json.load(open(sys.argv[1]));out=[]
for text in j['sentences']:
 out.append({'original':text,'spoken':doi_so_thanh_chu(text),'tokens':[{'display':w,'spoken':doi_so_thanh_chu(w)} for w in text.split()]})
print(json.dumps({'sentences':out},ensure_ascii=False))
