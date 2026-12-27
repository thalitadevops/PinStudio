"""PinStudio: local-only editor; Python standard library and FFmpeg."""
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import urllib.parse
import uuid
import wave
import math
import time
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("PINSTUDIO_DATA", ROOT / "data")).resolve()
DIST = ROOT / "frontend" / "dist"
PORT = 8765
TOKEN = secrets.token_urlsafe(32)  # UI only
PAIR_TICKET = None
EXT_TOKEN = secrets.token_urlsafe(32)
PAIRED_ORIGIN = None
PAIR_LOCK = threading.Lock()
MAX_UPLOAD = 250 * 1024 * 1024
MAX_DURATION = 1800
FORMATS = "mov,matroska,webm,mp3,wav,flac,ogg,aac"
ID_RE = re.compile(r"^[0-9a-f]{32}$")
EXT_ORIGIN = re.compile(r"^chrome-extension://[a-p]{32}$")
LOCAL = f"http://127.0.0.1:{PORT}"
PROCESS_LOCK = threading.Lock()
JOB_LOCK = threading.Lock()
JOBS = {}
MAX_STORE = 12 * 1024**3
DISK_RESERVE = 512 * 1024**2
MAX_FILE_OUT = 2 * 1024**3

class Invalid(ValueError):
    pass

def setup():
    for sub in ("assets", "sources", "exports", "temp"):
        (DATA / sub).mkdir(parents=True, exist_ok=True)

def cmd(args, timeout=1800):
    try:
        p = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, timeout=timeout, check=False)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Invalid("FFmpeg indisponível ou processamento excedeu o tempo limite.") from e
    if p.returncode:
        raise Invalid("FFmpeg não conseguiu processar este arquivo. Verifique o formato e se ele está íntegro.")
    return p.stdout

def input_args(path):
    return ["-protocol_whitelist", "file,pipe", "-format_whitelist", FORMATS, "-i", str(path)]

def ff(*args):
    return cmd(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
                "-threads", "2", "-filter_threads", "2", *map(str, args)])

def probe_info(path):
    raw = cmd(["ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe",
               "-format_whitelist", FORMATS, "-show_format", "-show_streams", "-of", "json", str(path)], 60)
    info = json.loads(raw)
    streams = info.get("streams", [])
    video = next((x for x in streams if x.get("codec_type")=="video" and not x.get("disposition",{}).get("attached_pic")),None)
    audio = next((x for x in streams if x.get("codec_type")=="audio"),None)
    def seconds(v):
        try:
            d=float(v)
            return d if math.isfinite(d) and d>0 else 0
        except (TypeError,ValueError): return 0
    container=seconds(info.get("format",{}).get("duration"))
    # Prefer stream duration, preventing a long audio tail from being offered as video.
    duration=seconds((video or audio or {}).get("duration")) or container
    if not 0<duration<=MAX_DURATION or container>MAX_DURATION:
        raise Invalid("Duração inválida ou superior a 30 minutos.")
    if video:
        w,h=video.get("width",0),video.get("height",0)
        if not (0<w<=7680 and 0<h<=7680 and w*h<=33_177_600):
            raise Invalid("Resolução de entrada acima do limite.")
    return duration, video, audio

def probe(path):
    duration,v,a=probe_info(path)
    return duration,bool(v),bool(a)

def usage():
    return sum(p.stat().st_size for p in DATA.rglob("*") if p.is_file() and not p.is_symlink())

def budget():
    return min(MAX_STORE-usage(), shutil.disk_usage(DATA).free-DISK_RESERVE)

def require_space(n):
    if n < 0 or budget()<n:
        raise Invalid("Armazenamento insuficiente (limite de 12 GiB ou reserva de disco).")

def bounded_ff(path,*args):
    cap=min(MAX_FILE_OUT,budget()-1024*1024)
    if cap<1024*1024:
        raise Invalid("Armazenamento insuficiente.")
    ff(*args,"-fs",str(cap),path)
    if not path.is_file() or path.stat().st_size>=cap-64*1024 or budget()<0:
        raise Invalid("Processamento excedeu o limite de armazenamento.")

def asset(id):
    if not isinstance(id, str) or not ID_RE.fullmatch(id):
        raise Invalid("Identificador inválido.")
    p = DATA / "assets" / f"{id}.json"
    if not p.is_file():
        raise Invalid("Arquivo não encontrado.")
    a=json.loads(p.read_text(encoding="utf-8"))
    if a.get("id")!=id or a.get("kind") not in ("video","audio"):
        raise Invalid("Metadados locais inválidos.")
    return a

def asset_path(a):
    return DATA / "assets" / (a["id"] + (".mp4" if a["kind"] == "video" else ".m4a"))

def source_path(a):
    return DATA/"sources"/(a["id"]+".bin")

def library():
    result=[]
    for p in (DATA/"assets").glob("*.json"):
        try:
            a=asset(p.stem)
            if asset_path(a).is_file() and source_path(a).is_file():
                result.append(a)
        except (Invalid,ValueError,OSError,TypeError,KeyError):
            continue
    return sorted(result,key=lambda a:str(a.get("name","")).lower())

def import_media(src, name, kind):
    if kind not in ("video", "audio"):
        raise Invalid("Tipo inválido.")
    if not 0<src.stat().st_size<=MAX_UPLOAD:
        raise Invalid("Arquivo vazio ou maior que 250 MB.")
    with src.open("rb") as source:
        digest=hashlib.file_digest(source,"sha256").hexdigest()
    for a in library():
        if a["sha256"]==digest and a["kind"]==kind:
            return a
    duration,video,audio=probe_info(src)
    if (kind=="video" and not video) or (kind=="audio" and not audio):
        raise Invalid("Arquivo não contém a faixa selecionada.")
    if kind=="audio" and video:
        raise Invalid("Importe um arquivo de áudio, não um vídeo.")
    require_space(src.stat().st_size+1024*1024)
    id=uuid.uuid4().hex
    a=dict(id=id,name=Path(name.replace("\\","/")).name[:160] or "Mídia",
           kind=kind,sha256=digest,duration_ms=round(duration*1000),audio=bool(audio))
    dest=asset_path(a); original=source_path(a)
    with tempfile.TemporaryDirectory(dir=DATA/"temp") as td:
        work=Path(td); tmp=work/("proxy"+dest.suffix); source=work/"source.bin"
        committed=False
        try:
            shutil.copyfile(src,source)
            if kind=="video":
                bounded_ff(tmp,*input_args(source),"-map","0:V:0","-map","0:a:0?","-t",f"{duration:.3f}",
                           "-vf","scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30",
                           "-c:v","libx264","-threads","2","-preset","veryfast","-crf","24","-pix_fmt","yuv420p",
                           "-c:a","aac","-ar","48000","-ac","2","-map_metadata","-1","-movflags","+faststart")
            else:
                bounded_ff(tmp,*input_args(source),"-vn","-map","0:a:0","-c:a","aac","-ar","48000","-ac","2","-map_metadata","-1")
            pd,pv,pa=probe(tmp)
            if kind=="video" and not pv or kind=="audio" and not pa or abs(pd-duration)>0.20:
                raise Invalid("Prévia incompleta ou formato inválido.")
            # Until both media files exist, the entry is not visible to library().
            meta=work/"meta.json";meta.write_text(json.dumps(a,ensure_ascii=False),encoding="utf-8")
            source.replace(original);tmp.replace(dest);meta.replace(DATA/"assets"/(id+".json"))
            committed=True;return a
        finally:
            if not committed:
                original.unlink(missing_ok=True);dest.unlink(missing_ok=True)

def integer(v, low, high):
    if type(v) is not int or not low <= v <= high:
        raise Invalid("Valor numérico inválido.")
    return v

def validate_project(spec):
    if not isinstance(spec,dict):raise Invalid("Projeto inválido.")
    clips=spec.get("clips")
    if not isinstance(clips,list) or not 1<=len(clips)<=80:raise Invalid("Adicione de 1 a 80 cortes.")
    sizes={"vertical":(1080,1920),"horizontal":(1920,1080),"square":(1080,1080),"vertical720":(720,1280)}
    fmt=spec.get("format")
    if not isinstance(fmt,str) or fmt not in sizes:raise Invalid("Formato inválido.")
    original=spec.get("original_audio",True)
    if type(original) is not bool:raise Invalid("Opção de áudio inválida.")
    soundtrack=spec.get("soundtrack")
    music=asset(soundtrack) if soundtrack else None
    if music and (music["kind"]!="audio" or not source_path(music).is_file()):raise Invalid("Trilha inválida.")
    span=spec.get("music_range")
    if span is not None:
        if not music or not isinstance(span,list) or len(span)!=2:
            raise Invalid("Trecho de música inválido.")
        start=integer(span[0],0,music["duration_ms"])
        end=integer(span[1],start+100,music["duration_ms"])
        music["range_ms"]=(start,end)
    volume=integer(spec.get("music_volume",70),0,100)/100
    validated=[];total=0;previous_frames=0
    for c in clips:
        if not isinstance(c,dict):raise Invalid("Corte inválido.")
        a=asset(c.get("asset_id"))
        if a["kind"]!="video" or not source_path(a).is_file():raise Invalid("Vídeo original não encontrado.")
        start=integer(c.get("start_ms"),0,a["duration_ms"])
        end=integer(c.get("end_ms"),start+100,a["duration_ms"])
        total+=end-start
        # Round cumulative duration to frames, not each clip independently.
        frames=(total*30+500)//1000
        validated.append((a,start,frames-previous_frames))
        previous_frames=frames
    if total>1800000:raise Invalid("A montagem pode ter até 30 minutos.")
    return sizes[fmt],original,music,volume,validated,previous_frames

def append_pcm(writer,path,samples):
    remaining=samples
    if path and path.is_file():
        with wave.open(str(path),"rb") as reader:
            if (reader.getnchannels(),reader.getsampwidth(),reader.getframerate())!=(2,2,48000):
                raise Invalid("Áudio intermediário inválido.")
            while remaining:
                chunk=reader.readframes(min(remaining,48000))
                if not chunk:break
                writer.writeframesraw(chunk);remaining-=len(chunk)//4
    while remaining:
        n=min(remaining,48000);writer.writeframesraw(bytes(n*4));remaining-=n

def render(spec,progress=lambda done,total,phase:None):
    (w,h),original,music,volume,clips,total_frames=validate_project(spec)
    # PCM is 4 bytes per stereo sample; ensure temporary space before writing.
    require_space(total_frames*1600*4+4*1024*1024)
    output_id=uuid.uuid4().hex;destination=DATA/"exports"/(output_id+".mp4")
    with tempfile.TemporaryDirectory(dir=DATA/"temp") as td:
        work=Path(td); joined_audio=work/"audio.wav"
        with wave.open(str(joined_audio),"wb") as writer:
            writer.setnchannels(2);writer.setsampwidth(2);writer.setframerate(48000)
            for i,(a,start,frames) in enumerate(clips):
                progress(i,len(clips),"Renderizando cortes")
                length=frames/30;samples=frames*1600;source=source_path(a)
                seg=work/f"seg{i:03}.mp4"
                bounded_ff(seg,"-ss",f"{start/1000:.3f}",*input_args(source),
                    "-map","0:V:0","-an","-vf",
                    f"scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,tpad=stop_mode=clone:stop_duration={length:.6f}",
                    "-frames:v",str(frames),"-c:v","libx264","-threads","2","-preset","veryfast","-crf","20",
                    "-pix_fmt","yuv420p","-g","30","-map_metadata","-1")
                _,v,_=probe_info(seg)
                if not v or int(v.get("nb_frames",0))!=frames:raise Invalid("Corte de vídeo incompleto.")
                pcm=work/"segment.wav"
                if original and a["audio"]:
                    bounded_ff(pcm,"-ss",f"{start/1000:.3f}",*input_args(source),
                        "-vn","-map","0:a:0","-t",f"{length:.6f}","-af","apad","-ar","48000","-ac","2","-c:a","pcm_s16le","-map_metadata","-1")
                require_space(samples*4)
                append_pcm(writer,pcm if pcm.exists() else None,samples);pcm.unlink(missing_ok=True)
        progress(len(clips),len(clips),"Finalizando vídeo e áudio")
        listing=work/"concat.txt"
        listing.write_text("".join(f"file 'seg{i:03}.mp4'\n" for i in range(len(clips))),encoding="ascii")
        joined=work/"joined.mp4"
        bounded_ff(joined,"-f","concat","-safe","1","-protocol_whitelist","file","-i",listing,"-c","copy")
        for i in range(len(clips)):(work/f"seg{i:03}.mp4").unlink()
        final=work/"final.mp4"
        args=[*input_args(joined),*input_args(joined_audio)]
        if music:
            trim=""
            if "range_ms" in music:
                start,end=music["range_ms"]
                trim=f"atrim=start={start/1000:.3f}:end={end/1000:.3f},asetpts=PTS-STARTPTS,"
            else:
                args+=["-stream_loop","-1"]
            args+=[*input_args(source_path(music)),
                   "-filter_complex_threads","2","-filter_complex",
                   f"[2:a]{trim}aresample=48000,aformat=channel_layouts=stereo,volume={volume}[m];[1:a][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:latency=1[a]",
                   "-map","0:v:0","-map","[a]"]
        else:args+=["-map","0:v:0","-map","1:a:0"]
        bounded_ff(final,*args,"-t",f"{total_frames/30:.6f}","-c:v","copy","-c:a","aac","-ar","48000","-ac","2","-map_metadata","-1","-movflags","+faststart")
        duration,v,a=probe_info(final)
        if not v or not a or int(v.get("nb_frames",0))!=total_frames or abs(duration-total_frames/30)>.08:
            raise Invalid("Exportação incompleta.")
        final.replace(destination)
    return {"id":output_id,"url":f"/output/{output_id}","preview_url":f"/preview-output/{output_id}","duration_ms":round(total_frames*1000/30)}

def trim_export(spec,progress=lambda *args:None):
    key=spec.get("id")
    if not isinstance(key,str) or not ID_RE.fullmatch(key):
        raise Invalid("Exportação inválida.")
    source=DATA/"exports"/(key+".mp4")
    if not source.is_file() or source.is_symlink():
        raise Invalid("Exportação não encontrada.")
    duration,video,audio=probe_info(source)
    if not video or not audio:
        raise Invalid("MP4 incompleto.")
    limit=round(duration*1000)
    start=integer(spec.get("start_ms"),0,limit)
    end=integer(spec.get("end_ms"),start+100,limit)
    # Exports are 30 fps. Use the same frame boundaries for sound and picture.
    first=(start*30+500)//1000
    frames=(end*30+500)//1000-first
    output_id=uuid.uuid4().hex
    progress(0,1,"Recortando MP4")
    with tempfile.TemporaryDirectory(dir=DATA/"temp") as td:
        final=Path(td)/"cut.mp4"
        bounded_ff(final,"-ss",f"{first/30:.9f}",*input_args(source),
                   "-t",f"{frames/30:.9f}","-map","0:v:0","-map","0:a:0",
                   "-c:v","libx264","-threads","2","-preset","veryfast","-crf","17",
                   "-c:a","aac","-b:a","192k","-movflags","+faststart")
        _,v,a=probe_info(final)
        if not v or not a or int(v.get("nb_frames",0))!=frames:
            raise Invalid("Recorte incompleto.")
        final.replace(DATA/"exports"/(output_id+".mp4"))
    return {"id":output_id,"url":f"/output/{output_id}","preview_url":f"/preview-output/{output_id}","duration_ms":round(frames*1000/30)}

def start_job(spec,trim=False):
    if not isinstance(spec,dict):raise Invalid("Dados inválidos.")
    if not trim:validate_project(spec)
    if not PROCESS_LOCK.acquire(False):raise Invalid("Outra importação ou exportação está em andamento.")
    id=uuid.uuid4().hex
    with JOB_LOCK:
        for old in list(JOBS)[:-19]:JOBS.pop(old,None)
        JOBS[id]={"state":"running","done":0,"total":1 if trim else len(spec["clips"]),"phase":"Preparando"}
    def update(done,total,phase):
        with JOB_LOCK:JOBS[id].update(done=done,total=total,phase=phase)
    def run():
        try:
            result=trim_export(spec,update) if trim else render(spec,update)
            with JOB_LOCK:JOBS[id].update(state="done",result=result)
        except Exception as e:
            with JOB_LOCK:JOBS[id].update(state="error",error=str(e) if isinstance(e,Invalid) else "Falha local na exportação.")
        finally:PROCESS_LOCK.release()
    try:threading.Thread(target=run,daemon=True).start()
    except Exception:
        with JOB_LOCK:JOBS.pop(id,None)
        PROCESS_LOCK.release();raise
    return id

class Handler(BaseHTTPRequestHandler):
    server_version = "PinStudio/0.2"
    timeout = 30
    def log_message(self, *args):
        pass
    def valid_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{PORT}"
    def origin(self):
        return self.headers.get("Origin", "")
    def valid_origin(self):
        o = self.origin()
        return not o or o == f"http://127.0.0.1:{PORT}" or bool(EXT_ORIGIN.fullmatch(o))
    def end_headers(self):
        o = self.origin()
        if EXT_ORIGIN.fullmatch(o) and self.valid_host() and (o==PAIRED_ORIGIN or urllib.parse.urlsplit(self.path).path=="/api/pair"):
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        super().end_headers()
    def json(self, status, value):
        raw = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def ui(self):
        return self.valid_host() and self.origin() in ("",f"http://127.0.0.1:{PORT}") and self.headers.get("Sec-Fetch-Site")=="same-origin"
    def authorized(self,allow_extension=False):
        token=self.headers.get("X-PinStudio-Token","")
        if not token.isascii():return False
        return (self.ui() and secrets.compare_digest(token,TOKEN)) or (
            allow_extension and self.valid_host() and PAIRED_ORIGIN is not None and self.origin()==PAIRED_ORIGIN and secrets.compare_digest(token,EXT_TOKEN))
    def do_OPTIONS(self):
        path=urllib.parse.urlsplit(self.path).path
        if not self.valid_host() or not EXT_ORIGIN.fullmatch(self.origin()) or not (path=="/api/pair" or path=="/api/import" and self.origin()==PAIRED_ORIGIN):
            return self.json(403,{"error":"Origem não permitida."})
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods","POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers","Content-Type, X-PinStudio-Token, X-Filename")
        self.end_headers()
    def send_file(self, p, mime, download=False):
        if not p.is_file():
            return self.json(404, {"error":"Arquivo não encontrado."})
        size = p.stat().st_size
        start,end = 0,size-1
        r = self.headers.get("Range")
        if r:
            m = re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})",r)
            if not m or (not m[1] and not m[2]):
                return self.json(416, {"error":"Intervalo inválido."})
            if m[1]:
                start = int(m[1]); end = min(end,int(m[2])) if m[2] else end
            else:
                start = max(0,size-int(m[2]))
            if not 0 <= start <= end < size:
                self.send_response(416); self.send_header("Content-Range",f"bytes */{size}"); self.end_headers(); return
        self.send_response(206 if r else 200)
        self.send_header("Content-Type",mime); self.send_header("Content-Length",str(end-start+1))
        self.send_header("Accept-Ranges","bytes")
        if r: self.send_header("Content-Range",f"bytes {start}-{end}/{size}")
        if download: self.send_header("Content-Disposition",'attachment; filename="pinstudio.mp4"')
        self.end_headers()
        with p.open("rb") as f:
            f.seek(start); remaining=end-start+1
            while remaining:
                block=f.read(min(1024*1024,remaining))
                if not block: break
                self.wfile.write(block); remaining-=len(block)
    def do_GET(self):
        if not self.valid_host() or not self.valid_origin():
            return self.json(403,{"error":"Origem não permitida."})
        path=urllib.parse.urlsplit(self.path).path
        if path=="/api/assets":
            return self.json(200,library()) if self.authorized() else self.json(403,{"error":"Token inválido."})
        if path=="/api/session":
            return self.json(200,{"token":TOKEN}) if self.ui() else self.json(403,{"error":"Abra o editor local."})
        if path.startswith("/api/jobs/"):
            if not self.authorized():return self.json(403,{"error":"Token inválido."})
            with JOB_LOCK:job=JOBS.get(path.split("/")[-1]);data=dict(job) if job else None
            return self.json(200,data) if data else self.json(404,{"error":"Exportação não encontrada."})
        # A top-level link may open the public shell, but APIs and media remain same-origin.
        if path=="/" and self.origin()=="" and self.headers.get("Sec-Fetch-Mode")=="navigate" and self.headers.get("Sec-Fetch-Dest")=="document":
            return self.send_file(DIST/"index.html","text/html; charset=utf-8")
        # Media and static files are not exposed to extensions or cross-site requests.
        if self.origin() not in ("",f"http://127.0.0.1:{PORT}") or self.headers.get("Sec-Fetch-Site") not in ("same-origin","none"):
            return self.json(403,{"error":"Abra o editor local."})
        if re.fullmatch(r"/media/[0-9a-f]{32}",path):
            try:a=asset(path.split("/")[-1])
            except (Invalid,ValueError,OSError):return self.json(404,{"error":"Mídia inexistente."})
            return self.send_file(asset_path(a),"video/mp4" if a["kind"]=="video" else "audio/mp4")
        if re.fullmatch(r"/preview-output/[0-9a-f]{32}",path):
            return self.send_file(DATA/"exports"/(path.split("/")[-1]+".mp4"),"video/mp4")
        if re.fullmatch(r"/output/[0-9a-f]{32}",path):
            return self.send_file(DATA/"exports"/(path.split("/")[-1]+".mp4"),"video/mp4",True)
        if path=="/":return self.send_file(DIST/"index.html","text/html; charset=utf-8")
        if re.fullmatch(r"/assets/[a-zA-Z0-9_.-]+",path):
            mime={".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"}.get(Path(path).suffix,"application/octet-stream")
            return self.send_file(DIST/path.lstrip("/"),mime)
        return self.json(404,{"error":"Não encontrado."})
    def do_POST(self):
        global PAIRED_ORIGIN, PAIR_TICKET
        url=urllib.parse.urlsplit(self.path)
        if url.path=="/api/pair":
            t=self.headers.get("X-PinStudio-Token","")
            if not self.valid_host() or not EXT_ORIGIN.fullmatch(self.origin()) or not t.isascii():
                return self.json(403,{"error":"Pareamento inválido."})
            with PAIR_LOCK:
                if (not PAIR_TICKET or PAIR_TICKET[0]!=self.origin() or time.monotonic()>=PAIR_TICKET[1]
                        or not secrets.compare_digest(t,PAIR_TICKET[2])):
                    return self.json(403,{"error":"Pareamento inválido ou expirado."})
                PAIR_TICKET=None
                if PAIRED_ORIGIN not in (None,self.origin()):return self.json(403,{"error":"Outra extensão já vinculada. Reinicie o editor."})
                PAIRED_ORIGIN=self.origin()
            return self.json(200,{"token":EXT_TOKEN})
        if not self.authorized(allow_extension=url.path=="/api/import"):
            return self.json(403,{"error":"Token ou origem inválidos."})
        if url.path.startswith("/api/delete-video/"):
            key=url.path[len("/api/delete-video/"):]
            if not ID_RE.fullmatch(key):
                return self.json(400,{"error":"Identificador inválido."})
            if not PROCESS_LOCK.acquire(False):
                return self.json(409,{"error":"Aguarde o processamento atual terminar."})
            try:
                a=asset(key)
                if a["kind"]!="video":
                    return self.json(400,{"error":"Selecione um vídeo."})
                paths=[asset_path(a),source_path(a),DATA/"assets"/(key+".json")]
                # Stage all files before deleting so a locked preview leaves the import intact.
                with tempfile.TemporaryDirectory(dir=DATA/"temp") as folder:
                    moved=[]
                    try:
                        for path in paths:
                            dest=Path(folder)/path.name
                            path.rename(dest)
                            moved.append((path,dest))
                    except OSError:
                        for path,dest in reversed(moved):
                            dest.rename(path)
                        raise
            except (Invalid,ValueError,FileNotFoundError):
                return self.json(404,{"error":"Vídeo não encontrado."})
            except OSError:
                return self.json(409,{"error":"Não foi possível excluir. Feche a prévia e tente novamente."})
            finally:
                PROCESS_LOCK.release()
            return self.json(200,{"deleted":key})
        if url.path=="/api/open-exports" or url.path.startswith("/api/open-exports/"):
            folder=DATA/"exports"
            args=[str(Path(os.environ["SystemRoot"])/"explorer.exe")]
            if url.path=="/api/open-exports":
                args.append(str(folder))
            else:
                key=url.path[len("/api/open-exports/"):]
                if not ID_RE.fullmatch(key):
                    return self.json(400,{"error":"Identificador inválido."})
                video=folder/(key+".mp4")
                if not video.is_file() or video.is_symlink():
                    return self.json(404,{"error":"MP4 não encontrado na pasta de exportações."})
                args.extend(["/select,",str(video)])
            try:
                subprocess.Popen(args,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            except OSError:
                return self.json(500,{"error":"Não foi possível abrir o Explorador do Windows."})
            return self.json(200,{"ok":True})
        if url.path=="/api/pair-ticket":
            origin="chrome-extension://"+self.headers.get("X-PinStudio-Extension","")
            if not EXT_ORIGIN.fullmatch(origin):
                return self.json(400,{"error":"Extensão inválida."})
            with PAIR_LOCK:
                if PAIRED_ORIGIN not in (None,origin):
                    return self.json(403,{"error":"Outra extensão vinculada."})
                ticket=secrets.token_urlsafe(32)
                PAIR_TICKET=(origin,time.monotonic()+30,ticket)
            return self.json(200,{"ticket":ticket})
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=MAX_UPLOAD or self.headers.get("Transfer-Encoding"):
                raise Invalid("Arquivo vazio, tamanho inválido ou maior que 250 MB.")
            if url.path=="/api/import":
                kind=urllib.parse.parse_qs(url.query).get("kind",["video"])[0]
                if self.origin()==PAIRED_ORIGIN and kind!="video":raise Invalid("Extensão só pode importar vídeos.")
                name=urllib.parse.unquote(self.headers.get("X-Filename","arquivo"))
                if not PROCESS_LOCK.acquire(False):return self.json(409,{"error":"Outra tarefa está em andamento. Tente novamente."})
                try:
                    require_space(n)
                    with tempfile.TemporaryDirectory(dir=DATA/"temp") as d:
                        p=Path(d)/"upload";deadline=time.monotonic()+180
                        with p.open("wb") as f:
                            remaining=n
                            while remaining:
                                if time.monotonic()>deadline:raise Invalid("Tempo de upload excedido.")
                                b=self.rfile.read1(min(remaining,1024*1024))
                                if not b:raise Invalid("Upload incompleto.")
                                f.write(b);remaining-=len(b)
                        result=import_media(p,name,kind)
                    return self.json(200,result)
                finally:PROCESS_LOCK.release()
            if url.path in ("/api/render","/api/trim-export"):
                if n>65536:raise Invalid("Projeto grande demais.")
                return self.json(202,{"job_id":start_job(json.loads(self.rfile.read(n)),trim=url.path=="/api/trim-export")})
            return self.json(404,{"error":"Rota inexistente."})
        except (Invalid,ValueError,TypeError,KeyError) as e:
            return self.json(400,{"error":str(e) if isinstance(e,Invalid) else "Dados inválidos."})
        except (socket.timeout,TimeoutError):
            return self.json(408,{"error":"Tempo de upload excedido."})
        except (OSError,subprocess.SubprocessError):
            return self.json(500,{"error":"Falha local de armazenamento ou processamento."})

def main():
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise SystemExit("Instale FFmpeg e FFprobe no PATH antes de iniciar.")
    if not (DIST/"index.html").is_file():
        raise SystemExit("Compile o frontend antes: cd frontend; npm install; npm run build")
    setup()
    print(f"Editor: {LOCAL}\nPareamento automático pelo Chrome.\nCtrl+C para encerrar.",flush=True)
    ThreadingHTTPServer(("127.0.0.1",PORT),Handler).serve_forever()
if __name__=="__main__":
    main()
