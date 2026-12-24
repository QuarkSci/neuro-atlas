"""Perceptual distance (CIEDE2000) between the system colours in src/scene/materials.ts, both colour modes.

Run from the repository root: python3 scripts/audit-palette.py
"""
import re,itertools,math,json
s=open('src/scene/materials.ts').read()
def lab(h):
    c=[int(h[i:i+2],16)/255 for i in(1,3,5)]; c=[x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4 for x in c]
    x=(.4124*c[0]+.3576*c[1]+.1805*c[2])/.95047;y=.2126*c[0]+.7152*c[1]+.0722*c[2];z=(.0193*c[0]+.1192*c[1]+.9505*c[2])/1.08883
    f=lambda t:t**(1/3) if t>.008856 else 7.787*t+16/116
    return 116*f(y)-16,500*(f(x)-f(y)),200*(f(y)-f(z))
def de(a,b):
    L1,a1,b1=a;L2,a2,b2=b;C1=math.hypot(a1,b1);C2=math.hypot(a2,b2);Cm=(C1+C2)/2;G=.5*(1-math.sqrt(Cm**7/(Cm**7+25**7)))
    a1*=1+G;a2*=1+G;C1=math.hypot(a1,b1);C2=math.hypot(a2,b2);h1=math.degrees(math.atan2(b1,a1))%360;h2=math.degrees(math.atan2(b2,a2))%360
    dh=h2-h1
    if dh>180:dh-=360
    if dh<-180:dh+=360
    dH=2*math.sqrt(C1*C2)*math.sin(math.radians(dh/2));L=(L1+L2)/2;C=(C1+C2)/2
    h=(h1+h2)/2 if abs(h1-h2)<=180 else ((h1+h2+360)/2)%360
    r=math.radians;T=1-.17*math.cos(r(h-30))+.24*math.cos(r(2*h))+.32*math.cos(r(3*h+6))-.2*math.cos(r(4*h-63))
    Sl=1+.015*(L-50)**2/math.sqrt(20+(L-50)**2);Sc=1+.045*C;Sh=1+.015*C*T
    Rt=-2*math.sqrt(C**7/(C**7+25**7))*math.sin(r(60*math.exp(-((h-275)/25)**2)))
    return math.sqrt(((L2-L1)/Sl)**2+((C2-C1)/Sc)**2+(dH/Sh)**2+Rt*(C2-C1)/Sc*dH/Sh)
for n in('ATLAS','REAL'):
    b=s[s.index(f'const {n}:'):];b=b[:b.index('\n}\n')]
    c={a.strip("'"):h for a,h in re.findall(r"^\s*('?[\w-]+'?): \{ color: '(#\w+)'",b,re.M)}
    r=sorted((round(de(lab(c[a]),lab(c[d])),1),a,d) for a,d in itertools.combinations(c,2))
    print(n,len(c),'juft<10:',sum(x[0]<10 for x in r),'juft<20:',sum(x[0]<20 for x in r));[print('  ',*x) for x in r[:14]]
