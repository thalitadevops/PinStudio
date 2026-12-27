import json
import os
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.request
import urllib.error
import hashlib
import time
import struct
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio

class StudioTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        studio.DATA=Path(cls.tmp.name)
        studio.setup()
        # Synthetic color clips and silence: no copyrighted media and no network.
        cls.red=studio.DATA/"red.mp4"; cls.blue=studio.DATA/"blue.mp4"; cls.sound=studio.DATA/"sound.wav"
        studio.ff("-f","lavfi","-i","color=c=red:s=160x240:r=30:d=2","-c:v","libx264","-pix_fmt","yuv420p",cls.red)
        studio.ff("-f","lavfi","-i","color=c=blue:s=240x160:r=30:d=2","-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-t","2","-c:v","libx264","-c:a","aac",cls.blue)
        studio.ff("-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-t","1","-c:a","pcm_s16le",cls.sound)
        cls.a=studio.import_media(cls.red,"red.mp4","video")
        cls.b=studio.import_media(cls.blue,"blue.mp4","video")
        cls.music=studio.import_media(cls.sound,"silence.wav","audio")
    @classmethod
    def tearDownClass(cls):cls.tmp.cleanup()
    def test_duplicate(self):
        self.assertEqual(studio.import_media(self.red,"copy.mp4","video")["id"],self.a["id"])
        self.assertEqual(len(studio.library()),3)
    def test_invalid(self):
        for bad in [{"clips":[]},{"clips":[{"asset_id":"../../secret","start_ms":0,"end_ms":100}],"format":"vertical720"},{"clips":[{"asset_id":self.a["id"],"start_ms":1000,"end_ms":500}],"format":"vertical720"}]:
            with self.assertRaises(studio.Invalid):studio.render(bad)
    def test_render_order_audio_and_timing(self):
        out=studio.render({"clips":[{"asset_id":self.b["id"],"start_ms":233,"end_ms":1066},{"asset_id":self.a["id"],"start_ms":100,"end_ms":833}],"format":"vertical720","soundtrack":self.music["id"],"original_audio":True,"music_volume":40})
        file=studio.DATA/"exports"/(out["id"]+".mp4")
        duration,video,audio=studio.probe(file)
        self.assertTrue(video and audio)
        self.assertAlmostEqual(duration,1.566,delta=.15)
        # Decode one central pixel in each segment to verify ordering and letterboxing.
        for seconds,expected in [(0.25,2),(1.1,0)]:
            rgb=studio.cmd(["ffmpeg","-v","error","-ss",str(seconds),"-i",str(file),"-frames:v","1","-vf","crop=2:2:360:640,format=rgb24","-f","rawvideo","pipe:1"])
            self.assertEqual(max(range(3),key=lambda i:rgb[i]),expected)
        before=file.read_bytes()
        cut=studio.trim_export({"id":out["id"],"start_ms":901,"end_ms":out["duration_ms"]})
        copy=studio.DATA/"exports"/(cut["id"]+".mp4")
        self.assertEqual(before,file.read_bytes())
        self.assertNotEqual(copy,file)
        duration,v,a=studio.probe_info(copy)
        self.assertTrue(a)
        self.assertEqual(int(v["nb_frames"]),20)
        rgb=studio.cmd(["ffmpeg","-v","error","-i",str(copy),"-frames:v","1","-vf","crop=2:2:360:640,format=rgb24","-f","rawvideo","pipe:1"])
        self.assertGreater(rgb[0],rgb[2])
        for start,end in [(500,100),(0,2000),(-1,300)]:
            with self.assertRaises(studio.Invalid):
                studio.trim_export({"id":out["id"],"start_ms":start,"end_ms":end})
    def test_original_preserved(self):
        self.assertEqual(studio.source_path(self.a).read_bytes(),self.red.read_bytes())
        self.assertEqual(studio.source_path(self.b).read_bytes(),self.blue.read_bytes())
    def test_quota(self):
        old=studio.MAX_STORE
        try:
            studio.MAX_STORE=1
            with self.assertRaises(studio.Invalid):studio.require_space(1024)
        finally:studio.MAX_STORE=old
    def test_exact_frame_duration(self):
        spec={"clips":[{"asset_id":self.a["id"],"start_ms":100,"end_ms":233} for _ in range(5)],"format":"vertical720","original_audio":False}
        result=studio.render(spec)
        duration,video,audio=studio.probe_info(studio.DATA/"exports"/(result["id"]+".mp4"))
        self.assertEqual(int(video["nb_frames"]),20)
        self.assertAlmostEqual(duration,20/30,delta=.02)
        self.assertTrue(audio)
    def test_non_silent_track_mix_and_mute(self):
        tone=studio.DATA/"test-signal.wav"
        studio.ff("-f","lavfi","-i","sine=frequency=1000:sample_rate=48000:duration=1","-c:a","pcm_s16le",tone)
        a=studio.import_media(tone,"test-signal.wav","audio")
        def rms(result):
            raw=studio.cmd(["ffmpeg","-v","error","-i",str(studio.DATA/"exports"/(result["id"]+".mp4")),"-map","0:a","-f","s16le","-ac","1","pipe:1"])
            vals=[v[0] for v in struct.iter_unpack("<h",raw)]
            return (sum(v*v for v in vals)/len(vals))**.5
        loud=studio.DATA/"with-sound.mp4"
        studio.ff("-i",self.red,"-i",tone,"-shortest","-c:v","copy","-c:a","aac",loud)
        video=studio.import_media(loud,"with-sound.mp4","video")
        spec={"clips":[{"asset_id":video["id"],"start_ms":0,"end_ms":600}],"format":"vertical720","original_audio":False}
        self.assertGreater(rms(studio.render({**spec,"original_audio":True})),100)
        quiet=studio.render(spec)
        mixed=studio.render({**spec,"soundtrack":a["id"],"music_volume":50})
        self.assertLess(rms(quiet),5)
        self.assertGreater(rms(mixed),100)
        delayed=studio.DATA/"delayed.wav"
        studio.ff("-i",tone,"-af","adelay=500:all=1",delayed)
        track=studio.import_media(delayed,"delayed.wav","audio")
        trimmed={**spec,"soundtrack":track["id"],"music_range":[550,800]}
        with self.assertRaises(studio.Invalid):
            studio.validate_project({**trimmed,"music_range":[800,550]})
        result=studio.render(trimmed)
        file=studio.DATA/"exports"/(result["id"]+".mp4")
        raw=studio.cmd(["ffmpeg","-v","error","-i",str(file),"-map","0:a","-f","s16le","-ar","48000","-ac","1","pipe:1"])
        samples=[abs(v[0]) for v in struct.iter_unpack("<h",raw)]
        self.assertGreater(max(samples[:9600]),100)
        self.assertGreater(len(samples),26000)
        self.assertLess(max(samples[16000:]),10)
    def test_processing_lock(self):
        spec={"clips":[{"asset_id":self.a["id"],"start_ms":0,"end_ms":300}],"format":"vertical720"}
        studio.PROCESS_LOCK.acquire()
        try:
            with self.assertRaises(studio.Invalid):studio.start_job(spec)
        finally:studio.PROCESS_LOCK.release()
    def test_reject_malformed_file(self):
        bogus=studio.DATA/"fake.mp4"
        bogus.write_bytes(b"this is not a video")
        with self.assertRaises(studio.Invalid):studio.import_media(bogus,"fake.mp4","video")
    def test_http_guards_and_range(self):
        server=studio.ThreadingHTTPServer(("127.0.0.1",0),studio.Handler)
        port=server.server_address[1]; old=studio.PORT;studio.PORT=port
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        base=f"http://127.0.0.1:{port}"
        ext="chrome-extension://"+"a"*32;other="chrome-extension://"+"b"*32
        def req(path,headers=None,data=None):
            return urllib.request.urlopen(urllib.request.Request(base+path,headers={"Sec-Fetch-Site":"same-origin",**(headers or {})},data=data),timeout=30)
        def rejected(path,headers=None,data=None,code=403):
            with self.assertRaises(urllib.error.HTTPError) as c:req(path,headers,data)
            with c.exception as response:
                self.assertEqual(response.code,code)
        ui={"X-PinStudio-Token":studio.TOKEN}
        try:
            rejected("/api/assets")
            rejected("/api/assets",{**ui,"Origin":"https://evil.invalid"})
            rejected("/api/session",{"Sec-Fetch-Site":"cross-site"})
            self.assertEqual(json.load(req("/api/session"))["token"],studio.TOKEN)
            self.assertEqual(len(json.load(req("/api/assets",ui))),3)
            route="/api/delete-video/"
            rejected(route+self.a["id"],{},b"")
            rejected(route+self.music["id"],ui,b"",400)
            rejected(route+"../bad",ui,b"",400)
            sample=studio.DATA/"temporary.mp4"
            studio.ff("-f","lavfi","-i","color=c=green:s=160x240:d=1",sample)
            video=studio.import_media(sample,sample.name,"video")
            with studio.PROCESS_LOCK:
                rejected(route+video["id"],ui,b"",409)
            with req(route+video["id"],ui,b"") as response:
                self.assertEqual(json.load(response)["deleted"],video["id"])
            self.assertTrue(sample.is_file())
            self.assertFalse(studio.asset_path(video).exists())
            self.assertFalse(studio.source_path(video).exists())
            self.assertFalse((studio.DATA/"assets"/(video["id"]+".json")).exists())
            self.assertEqual(len(studio.library()),3)
            with req("/media/"+self.a["id"],{"Range":"bytes=0-31"}) as r:
                self.assertEqual(r.status,206);self.assertEqual(len(r.read()),32)
            rejected("/media/"+self.a["id"],{"Origin":ext})
            rejected("/api/pair",{"Origin":ext,"X-PinStudio-Token":"invalid"},b"")
            rejected("/api/pair",{"Origin":ext,**ui},b"")
            ticket_headers={**ui,"X-PinStudio-Extension":"a"*32}
            rejected("/api/pair-ticket",{},b"")
            rejected("/api/pair-ticket",{**ticket_headers,"Origin":ext},b"")
            rejected("/api/pair-ticket",{**ticket_headers,"X-PinStudio-Extension":"invalid"},b"",400)
            def issue():
                return json.load(req("/api/pair-ticket",ticket_headers,b""))["ticket"]
            expired=issue()
            studio.PAIR_TICKET=(ext,0,expired)
            rejected("/api/pair",{"Origin":ext,"X-PinStudio-Token":expired},b"")
            ticket=issue()
            rejected("/api/pair",{"Origin":other,"X-PinStudio-Token":ticket},b"")
            pair_headers={"Origin":ext,"X-PinStudio-Token":ticket}
            session=json.load(req("/api/pair",pair_headers,b""))["token"]
            rejected("/api/pair",pair_headers,b"")
            rejected("/api/pair-ticket",{**ticket_headers,"X-PinStudio-Extension":"b"*32},b"")
            self.assertEqual(json.load(req("/api/pair",{"Origin":ext,"X-PinStudio-Token":issue()},b""))["token"],session)
            accepted={"Origin":ext,"X-PinStudio-Token":session,"X-Filename":"test.mp4"}
            rejected("/api/assets",accepted)
            rejected("/api/render",accepted,b"{}")
            rejected("/api/import?kind=audio",accepted,self.sound.read_bytes(),400)
            rejected("/api/import?kind=video",{**accepted,"Origin":other},self.red.read_bytes())
            self.assertEqual(json.load(req("/api/import?kind=video",accepted,self.red.read_bytes()))["id"],self.a["id"])
            # Job endpoint is visible only to editor. Poll completion and check download.
            spec={"clips":[{"asset_id":self.a["id"],"start_ms":0,"end_ms":300}],"format":"vertical720"}
            with req("/api/render",ui,json.dumps(spec).encode()) as r:
                self.assertEqual(r.status,202);job=json.load(r)["job_id"]
            rejected("/api/jobs/"+job,accepted)
            for _ in range(100):
                state=json.load(req("/api/jobs/"+job,ui))
                if state["state"]!="running":break
                time.sleep(.1)
            self.assertEqual(state["state"],"done",state)
            folder="/api/open-exports"
            key=state["result"]["id"]
            with patch.object(studio.subprocess,"Popen") as launch:
                rejected(folder,{},b"")
                rejected(folder,accepted,b"")
                rejected(folder+"/../secret",ui,b"",400)
                rejected(folder+"/"+"0"*32,ui,b"",404)
                launch.assert_not_called()
                with req(folder,ui,b"") as r:self.assertTrue(json.load(r)["ok"])
                self.assertEqual(launch.call_args.args[0][-1],str(studio.DATA/"exports"))
                with req(folder+"/"+key,ui,b"") as r:self.assertTrue(json.load(r)["ok"])
                self.assertEqual(launch.call_args.args[0][1:],["/select,",str(studio.DATA/"exports"/(key+".mp4"))])
            with req(state["result"]["url"]) as r:self.assertEqual(r.status,200)
            with req(state["result"]["preview_url"],{"Range":"bytes=0-31"}) as r:self.assertEqual(r.status,206)
        finally:server.shutdown();server.server_close();studio.PORT=old;studio.PAIRED_ORIGIN=None
if __name__=="__main__":unittest.main(verbosity=2)
