import re, subprocess, time, pathlib, xml.etree.ElementTree as ET
def adb(*args):
    for retry in range(5):
        try:
            return subprocess.check_output(['adb',*map(str,args)],timeout=30)
        except subprocess.SubprocessError:
            if retry==4: raise
            time.sleep(3)
            subprocess.run(['adb','reconnect','offline'],timeout=10)
def snap(name):
    time.sleep(5)
    img=adb('exec-out','screencap','-p')
    pathlib.Path('shots/'+name+'.png').write_bytes(img)
    for _ in range(3):
        try:
            adb('shell','uiautomator','dump','/sdcard/shot.xml')
            data=adb('exec-out','cat','/sdcard/shot.xml')
            root=ET.fromstring(data)
            pathlib.Path('shots/'+name+'.xml').write_bytes(data)
            return list(root.iter('node'))
        except Exception:
            time.sleep(1)
    return []
def tap(nodes,pattern):
    for n in nodes:
        if n.get('package')!='com.playshiphead.app': continue
        if any(re.search(pattern,n.get(k,''),re.I) for k in ['text','content-desc','resource-id']):
            x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')))
            if r>x and b>y:
                adb('shell','input','tap',(x+r)//2,(y+b)//2)
                return True
    return False
def launch():
    adb('shell','am','force-stop','com.playshiphead.app')
    adb('shell','am','start','-W','-n','com.playshiphead.app/.MainActivity')
    time.sleep(8)
launch()
time.sleep(18)
def touch(x,y):
    adb('shell','input','tap',x,y)
snap('01-start')
touch(540,1256)
snap('02-home')
touch(540,1255)
snap('03-deal')
touch(765,1500)
time.sleep(7)
snap('08-swap')
from PIL import Image
im=Image.open('shots/08-swap.png').convert('RGB')
runs=[]
for y in range(1110,1810,4):
    xs=[x for x in range(24,1056,4) if (lambda r,g,b:r>177 and 125<g<230 and r>b+42 and g>b+20)(*im.getpixel((x,y)))]
    if len(xs)>42: runs.append((len(xs),xs[len(xs)//2],y))
if runs:
    _,x,y=max(runs)
    touch(x,min(y+8,1800))
    time.sleep(6)
    snap('09-table')
