"""Train compact cross-lingual LSA vectors on paired concept contexts. Offline."""
from pathlib import Path
import json, numpy as np, re
rows=[line.split('|') for line in Path('data/topics.txt').read_text(encoding='utf8').splitlines()]
groups=sorted(set(r[0] for r in rows))
def tokenize(s):
    return re.sub('[أإآ]','ا',s.lower()).replace('ة','ه').replace('ى','ي').replace(',',' ').split()
vocab=sorted(set(w for r in rows for w in tokenize(' '.join(r[1:])) if len(w)>1))
x=np.zeros((len(vocab),len(rows)+len(groups)))
for i,(group,en,ar,aliases,context) in enumerate(rows):
    for word in set(tokenize(' '.join([en,ar,aliases,context]))):
        if word in vocab:
            j=vocab.index(word)
            x[j,i]=1
            x[j,len(rows)+groups.index(group)]=.52
x*=np.log(1+len(rows)/(1+(x[:,:len(rows)]>0).sum(1)))[:,None]
u,s,v=np.linalg.svd(x,full_matrices=False)
def quant(a):
    return np.rint(a / np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-7)*120).astype(int).tolist()
z=u[:,:34]*s[:34]
m=dict(words=dict(zip(vocab,quant(z))),centers=quant(x[:,:len(rows)].T@z))
for name,data in [('model',m),('labels',[r[:4] for r in rows])]:
    Path('src/'+name+'.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(rows),'classes',len(vocab),'tokens')
