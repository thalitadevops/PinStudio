"""Windows launcher for the local editor."""
import os
import shutil
import sys
import urllib.request
from pathlib import Path

base = Path(sys.executable).parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parents[1]
os.environ.setdefault("PINSTUDIO_DATA", str(base / "data"))
import studio

if getattr(sys, "frozen", False):
    studio.DIST = Path(sys._MEIPASS) / "frontend" / "dist"


def launch():
    url = studio.LOCAL + "/"
    try:
        server = studio.ThreadingHTTPServer(("127.0.0.1", studio.PORT), studio.Handler)
    except OSError:
        req = urllib.request.Request(url, headers={"Sec-Fetch-Site": "none"})
        with urllib.request.urlopen(req, timeout=3) as response:
            if b"<title>PinStudio" not in response.read(4096):
                raise RuntimeError("Porta 8765 ocupada por outro programa.")
        os.startfile(url)
        return
    with server:
        if not all(shutil.which(name) for name in ("ffmpeg", "ffprobe")):
            for folder in [base / "bin", *(base / "espelho").glob("ffmpeg*/bin")]:
                if all((folder / name).is_file() for name in ("ffmpeg.exe", "ffprobe.exe")):
                    os.environ["PATH"] = str(folder) + os.pathsep + os.environ.get("PATH", "")
                    break
            else:
                raise RuntimeError("Instale o FFmpeg ou coloque ffmpeg.exe e ffprobe.exe na pasta bin.")
        studio.setup()
        print("PinStudio -", url, flush=True)
        print("Mantenha esta janela aberta. Para encerrar, pressione Ctrl+C.")
        os.startfile(url)
        server.serve_forever()


if __name__ == "__main__":
    try:
        launch()
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        print("Erro ao iniciar:", exc)
        input("Pressione Enter para sair.")
