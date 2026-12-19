DUB="dub_off15.m4a"
import sys, os, re, subprocess, time, threading
sys.path.insert(0, r"C:/Users/Joao/.gemini/antigravity/scratch/NuvioTVSmart/services/vipsclub")
os.environ["REMUX_DIR"] = os.path.abspath("sess")
import dubsync, remux
dubsync.check_url = lambda u: None
F = remux.FFMPEG
def run(cmd): return subprocess.run(cmd, capture_output=True, text=True).stdout + ""
def probe(m3u8):
    v = subprocess.run([F,"-hide_banner","-i",m3u8,"-vf","signalstats,metadata=print:file=-:key=lavfi.signalstats.YAVG","-an","-f","null","-"],capture_output=True,text=True)
    a = subprocess.run([F,"-hide_banner","-i",m3u8,"-af","astats=metadata=1:reset=1,ametadata=print:file=-:key=lavfi.astats.Overall.RMS_level","-vn","-f","null","-"],capture_output=True,text=True)
    return v.stdout, a.stdout, v.stderr
def times(v, a):
    flashes=[]; pts=None
    for l in v.splitlines():
        m=re.search(r"pts_time:([\d.]+)",l)
        if m: pts=float(m.group(1))
        m=re.search(r"YAVG=([\d.]+)",l)
        if m and float(m.group(1))>128: flashes.append(pts)
    beeps=[]; pts=None
    for l in a.splitlines():
        m=re.search(r"pts_time:([\d.]+)",l)
        if m: pts=float(m.group(1))
        m=re.search(r"RMS_level=(-?[\d.inf]+)",l)
        if m and m.group(1)!="-inf" and float(m.group(1))>-30: beeps.append(pts)
    def groups(xs):
        out=[]
        for x in xs:
            if not out or x-out[-1][-1]>1.0: out.append([x])
            else: out[-1].append(x)
        return [g[0] for g in out]
    return groups(flashes), groups(beeps)
def case(name, **kw):
    t0=time.time()
    r = remux.start("http://127.0.0.1:4477/movie_hevc.mp4","http://127.0.0.1:4477/"+DUB,client=name,**kw)
    d = os.path.join(os.environ["REMUX_DIR"], r["session_id"])
    # wait until ffmpeg finishes (ENDLIST)
    for _ in range(120):
        txt=open(os.path.join(d,"index.m3u8")).read()
        if "ENDLIST" in txt: break
        time.sleep(0.5)
    first_ready=time.time()-t0
    v,a,err=probe(os.path.join(d,"index.m3u8"))
    f,b=times(v,a)
    print(f"{name}: kw={kw} start-in={first_ready:.1f}s flashes={[round(x,2) for x in f]} beeps={[round(x,2) for x in b]}")
    if f and b:
        n=min(len(f),len(b))
        print("   diffs (beep - flash):", [round(b[i]-f[i],3) for i in range(n)])
    print("   playlist head:", txt.splitlines()[:8])
    ff=subprocess.run([F,"-hide_banner","-i",os.path.join(d,"index.m3u8")],capture_output=True,text=True).stderr
    print("   ", [l.strip()[:110] for l in ff.splitlines() if "Stream" in l])
    remux.cleanup(r["session_id"])

DUB="dub_neg.m4a"
case("neg-ratio", offset=-1.0, ratio=0.96, start_at=0)
case("neg-ratio-seek", offset=-1.0, ratio=0.96, start_at=12)
