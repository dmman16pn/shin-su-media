import re
from context_qa import measure_context

def rate(a,b):
    a,b=(re.sub(r'[^\w]','',s.lower()) for s in (a,b));d=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        prev,d[0]=d[0],i
        for j,y in enumerate(b,1):
            old=d[j];d[j]=min(d[j]+1,d[j-1]+1,prev+(x!=y));prev=old
    return d[-1]/max(1,len(a))

parts=['Hàng hóa có sẵn tại kho, anh chị ở gần cứ ghé lựa trực tiếp, còn ở xa bên em đóng hàng giao đi toàn quốc luôn nghen!', 'Bà con đang ở tỉnh nào, bình luận tên tỉnh bên dưới để em tư vấn lấy hàng cho mình nha!']
assert all(v['error_rate']==0 for v in measure_context(' '.join(parts),parts,rate))
bad=' '.join(parts).replace('nghen','nha')
assert rate(' '.join(parts),bad)<.02
assert max(v['error_rate'] for v in measure_context(bad,parts,rate))>.02
assert measure_context('Không có mốc chia.',parts,rate)[0]['error_rate']==1
assert measure_context('Bà con Bà con',parts,rate)[0]['error_rate']==1
assert all(v['error_rate']==0 for v in measure_context(' '.join(parts).lower(),parts,rate))
print('PASS original-sentence context QA: exact/case/boundaries; aggregate dilution cannot hide wrong final word')
