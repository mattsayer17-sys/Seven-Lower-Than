import re, subprocess, time, pathlib, xml.etree.ElementTree as ET
def adb(*args):
    return subprocess.check_output(['adb',*map(str,args)],timeout=30)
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
    time.sleep(14)
launch()
nodes=snap('01-start')
for trial in range(4):
    if tap(nodes,'play as guest|firstGuest'):
        break
    nodes=snap('wait'+str(trial))
else:
    raise RuntimeError('No guest control')
if True:
    nodes=snap('02-home')
    if tap(nodes,'play now|hQuick'):
        table=snap('03-deal')
        if tap(table,'lock in|lockIn'):
            snap('04-game')
    launch()
    nodes=snap('05-resume')
    if not tap(nodes,'game setup|hPlay'):
        if tap(nodes,'Shiphead home|bHome'):
            nodes=snap('06-menu')
            tap(nodes,'game setup|hPlay')
    snap('07-setup')
