# Joins pictures from out/ into one sheet: python3 contact-sheet.py sheet.png 1800 pump0,pump1,pump2 knee0,knee1,knee2
import os, sys
from PIL import Image
out,W=sys.argv[1],int(sys.argv[2]);rows=[r.split(',') for r in sys.argv[3:]];R=[];H=0
for r in rows:
    a=[Image.open(os.path.join(os.path.dirname(__file__), 'out', k + '.png')).convert('RGB') for k in r];h=min(i.height for i in a);a=[i.resize((int(i.width*h/i.height),h)) for i in a];k=min(1,W/sum(i.width for i in a));a=[i.resize((int(i.width*k),int(i.height*k)),Image.LANCZOS) for i in a];R.append(a);H+=a[0].height
s=Image.new('RGB',(W,H));y=0
for a in R:
    x=0
    for i in a: s.paste(i,(x,y));x+=i.width
    y+=a[0].height
s.save(out)
