"""Calibração das plantas comerciais de abril de 2026, em coordenadas do mapa."""
from PIL import Image
from io import BytesIO

# Hash do PDF, hash do WebP e posição do desenho completo no mapa.
PLANS = {
    'verde': ('a2ad3e2be621a7b0124ea05ae744f5d04368ae65503874f8b69343ac213b3531',
              '0ecaa9dad5c3dcfe42347546c9ff1c597306a88a69096007fc3f75bfe63202f2', [0,-3,3327,3598]),
    'amarelo': ('7f0f70af5c0795271d5ce4eada7703785d26b24d07933ed1463a76d25ede8b36',
                '59c362d562f2282d84c5e8532ead989433a1a0626a10bc0fc224a1b08e4bf447',[196,5,2653,3756]),
    'azul': ('6d982d57be7995b401b100132f6f084b5b2d5d26fa51fc7834e70fe77515a9cc',
             'ab0dc1753ec2574284ff5dcb8b85ae34d2f0a41f26310b87d573e9522315817e',[19,-72,3158,3720]),
    'roxo': ('3a5a89e971d0a83034f85d3119220f6c274d85b86c5ea546da8bc3d682beafff',
             'f101b713f35778c1df98df293b3846e392484a6261f3c3340b0fdf951d237697',[104,-26,2769,3797]),
    'branco': ('154b53fe42061bceed380ab61c010b20ab9ae672475d9afdd7035ef23b875726',
               '47f3732b79c6ea994ebb5ad18464bfb4dd2d98b93a7190cf050985af9a4f708c',[-88,46,3108,3557])
}
ROADS='R2DMR RCRFR RSJS RGVSM RCNDD RGNBZ RFLPX RMJFC RBDRB RSNPM RGNSM R24DM RTRGN AVIMP RPRIS'.split()


def white():
    cells={}
    def row(prefix, nums, xs, y, w=166, h=131):
        for n,x in zip(nums,xs,strict=True):
            cells[prefix+str(n)]=[x,y,w,h]
    row('A13DM',[2260,2250],[1706,1925],216,59,61)
    row('TVBTR',[2215,2203,2191,2179,2157,2146,2133],[620,793,966,1139,1657,1831,2004],410)
    row('TVBTR',[2204],[793],687)
    row('RMDAL',[2123],[620],687)
    row('AVDMO',[2199],[793],826,166,269)
    row('AVDMO',[2134],[2004],687)
    row('AVDMO',[2141],[1831],965)
    row('AVDMO',[2146],[1831],1241)
    row('AVMTB',[2191,2145,2133],[966,1831,2004],1933)
    row('TVPR',[2146],[1831],1794)
    row('TVPR',[2145],[1831],1379,166,271)
    for prefix,x,ns in [('RLBBR',1139,[2123,2131,2139,2159,2167,2175,2191,2199]),
                        ('RGLRC',1657,[2124,2132,2140,2160,2168,2176,2192,2200]),
                        ('RSNJG',2177,[None,None,2140,2160,None,2176,2192,2200])]:
        for n,y in zip(ns,[687,826,965,1241,1379,1518,1794,1933]):
            if n: row(prefix,[n],[x],y)
    for prefix,x,ys in [
        ('APCBR',2508,{2126:649,2130:723,2138:853,2142:925,2146:1001,2158:1202,
                       2162:1276,2174:1480,2178:1553,2186:1684,2190:1758,2202:1961,2206:2036,2210:2109}),
        ('RANPM',273,{2125:649,2137:853,2141:926,2145:1000,2153:1130,2157:1203,
                      2161:1276,2209:2108,2217:2237,2221:2310,2225:2383,2233:2461,2237:2534,2241:2607})]:
        for n,y in ys.items(): row(prefix,[n],[x],y,183,68)
    cells['APCBR2250']=[1300,2756,1390,823]
    cells['APCBR2110']=[2430,280,125,125]
    return cells


def other_layout(sector,webp):
    if sector=='branco':
        return white()
    im=Image.open(BytesIO(webp)).convert('RGB')
    cells={}
    def add(code,x,y,w,h):
        cells[code]=[round(x),round(y),w,h]
    # O sentido da numeração e a largura dos módulos mudam entre os setores.
    if sector=='azul':
        columns=[(629,676)]+[(round(764+116.2*j),round(792+116.2*j)) for j in range(13)]
        blocks=[(845,1319,7),(1216,1287,11),(1774,1239,4),(2006,1219,5),
                (2285,1195,9),(2750,1155,13)]
        pitch=46.5
    elif sector=='amarelo':
        columns=[(round(710+131.36*j),round(742+131.36*j)) for j in range(13)]
        blocks=[(654,2320,16),(1179,2280,9),(1704,2240,8),(2177,2204,30)]
        pitch=52.51
    else:
        columns=[(round(706+131.8*j),round(738+131.8*j)) for j in range(13)]
        blocks=[(642,3320,9),(1169,3280,9),(1696,3240,10),(2276,3196,13)]
        pitch=52.76
    for y0,start,count in blocks:
        half=sector=='amarelo' and start in (2320,2204)
        for j in range(count):
            y=round(y0+j*pitch/(2 if half else 1))
            n=start-j*(2 if half else 4)
            for i,pair in enumerate(columns):
                for side,x in enumerate(pair):
                    w=23 if sector=='azul' else 25
                    h=42 if sector=='azul' else (20 if half else 46)
                    if sector=='azul' and i==0 and not side:w=41
                    # Espaços vazios, desvios junto às escadas e quiosques
                    # não devem herdar a numeração da fileira vizinha.
                    def matches(rgb):
                        r,g,b=rgb
                        if sector=='azul':return b>70 and r<65 and g<65
                        if sector=='roxo':return b>150 and b-r>45 and r>75 and g<155
                        return r>190 and g>185 and b<70
                    patch=im.crop((x,y,x+w,y+h))
                    if sum(matches(rgb) for rgb in patch.getdata())>=w*h*.89:
                        add(ROADS[i+side]+str(n+side),x,y,w,h)
    if sector=='azul':
        for n,x in [(1250,2164),(1250,2047),(1250,1931),(1250,1815),(1250,885)]:
            street={2164:'RPRIS',2047:'AVIMP',1931:'RTRGN',1815:'R24DM',885:'RGVSM'}[x]
            add(street+str(n),x,1682,41,22)
        for j in range(3):add('R2DMR'+str(1263-4*j),649,1495+j*46.5,22,41)
        add('RSJS1258',769,1589,41,22)
        add('RCRFR1251',769,1653,41,22)
        for n,x in [(1224,795),(1220,862),(1216,909),(1212,955),(1208,1002),(1204,1048),(1200,1094),
                    (1174,1373),(1170,1420),(1166,1466),(1162,1513),(1158,1559),(1154,1606),(1150,1653),(1146,1699)]:
            add('AVALN'+str(n),x,3445,60 if n in (1224,1146) else 41,32)
        for n,y in [(1176,2025),(1172,2071),(1168,2117),(1164,2680),(1160,2735),(1156,2790)]:
            add('ADMMN'+str(n),446,y,80,41 if n>=1168 else 51)
        for n,y,h in [(1134,2845,230),(1118,3083,168),(1110,3257,57),(1106,3317,57)]:
            add('ADMMN'+str(n),445,y,102,h)
        for n,y in [(1288,1220),(1274,1313),(1268,1406),(1262,1500),(1253,1599),(1248,1692)]:
            add('ADMMN'+str(n),445,y,40,66)
        for i in range(14):
            add(ROADS[i+1]+'1106',652+116.2*i,3355,41,23)
        for start,y in [(1317,868),(1237,1797),(1221,1983),(1157,2727),(1141,2913),(1109,3285)]:
            for j in range(3):add('RPRIS'+str(start-j*4),2274,y+j*46.5,23,42)
        return cells
    if sector=='amarelo':
        for i in range(10):
            add('AVCRP'+str(2236-i*4),742+51.8*i,3113,44,55)
            add('AVCRP'+str(2156-i*4 if i<3 else 2146-(i-3)*4),1793+52.5*i,3145,44,24)
            add('AVALN'+str(2235-i*4),742+52.5*i,3491,44,25)
            add('AVALN'+str(2157-i*4),1793+52.5*i,3491,44,25)
        for i in range(4):
            for n,y in [(2235,3176),(2234,3385),(2157,3176),(2158,3385)]:
                num=n-[0,12,24,36][i]
                if n in [2235,2234]:num=n-[0,12,24,34][i]
                if n==2158:num=[2158,2146,2134,2122][i]
                add('RJSA'+str(num),(742 if n>2200 else 1791)+131*i,y,124,98)
        add('AVCRP2170',1523,3075,208,94)
        add('RJSA2169',1523,3177,208,95)
        add('RJSA2170',1523,3386,122,95)
        add('RJSA2162',1655,3386,77,95)
        for n,y in [(2254,1516),(2246,1635),(2238,1729),(2234,1782),
                    (2190,2357),(2182,2471),(2158,2778),(2154,2833),(2138,3042),(2134,3099),
                    (2118,3309),(2106,3464)]:
            add('ADMMN'+str(n),476,y,90,47) if n not in [2254,2246] else add('ADMMN'+str(n),485,y,65,48)
        for n,y in [(2285,1095),(2281,1149),(2277,1207),(2173,2563),(2101,3519),(2153,2832),(2149,2889),
                    (2141,2987),(2137,3042),(2133,3099)]:
            add('RPRIS'+str(n),2487,y,88,46)
    else:
        for n,x,w in [(3218,761,133),(3200,1124,104),(3154,1595,104),(3146,1818,214),(3142,2040,102),(3134,2146,106)]:
            add('AVCRP'+str(n),x,3070,w,95)
        for n,x,w in [(3215,840,150),(3211,994,155),(3149,1670,160),(3143,1840,168),(3133,2018,145)]:
            add('RJSA'+str(n),x,3176,w,94)
        add('RJSA3122',2203,3379,108,208)
        add('RGNBZ3112',1004,3379,262,101)
        add('RGNBZ3108',1004,3486,262,101)
        for n,y in [(3270,1296),(3250,1565),(3246,1622),(3238,1720),
                    (3230,1832),(3222,1931),(3218,1987),(3182,2465),
                    (3174,2562),(3158,2775),(3154,2830),(3150,2884),
                    (3142,2985),(3138,3042),(3134,3096),(3118,3309)]:
            add('ADMMN'+str(n),471,y,91,47)
        for n,y in [(3319,665),(3315,720),(3311,777),(3287,1087),(3247,1622),
                    (3223,1931),(3215,2043),(3187,2409),(3183,2463),
                    (3159,2773),(3155,2829),(3151,2884),(3139,3042),(3135,3096)]:
            add('RPRIS'+str(n),2490,y,91,46)
    level=2000 if sector=='amarelo' else 3000
    for i,x in enumerate([1266,1401,1532,1664,1796,1927]):
        if i==5 and level==2000:break
        add('PR'+str(level+4+i),x,83,117,134)
    add('PR'+str(level+2),899,136,137,84)
    add('PR'+str(level+1),876,254,153,180)
    return cells
