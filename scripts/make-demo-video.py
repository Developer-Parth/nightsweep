#!/usr/bin/env python3
"""Build the Nightsweep demo video from the run's own artefacts.

No screen recorder: every frame is rendered from the real files the shift wrote
(the log, the state, the morning report), so what is on screen is what the run
produced. Captions carry the narration, so the video works muted.

    python3 scripts/make-demo-video.py            # writes /downloads/nightsweep-demo.mp4
"""
import json
import os
import re
import shutil
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

W, H = 1920, 1080
BG = (13, 17, 23)
PANEL = (22, 27, 34)
FG = (201, 209, 217)
DIM = (139, 148, 158)
GREEN = (63, 185, 80)
BLUE = (88, 166, 255)
YELLOW = (210, 168, 45)
RED = (248, 81, 73)
PURPLE = (188, 140, 255)

MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANS_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/downloads/nightsweep-demo.mp4"


def f(path, size):
    return ImageFont.truetype(path, size)


def read(path, default=""):
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except OSError:
        return default


def stats():
    log = read(os.path.join(ROOT, "runs/night-shift-v3.log")).strip().split("\n")
    log = [l for l in log if l]
    try:
        state = json.loads(read(os.path.join(ROOT, "state/night-shift-v3.json"), "{}"))
    except json.JSONDecodeError:
        state = {}
    entries = list((state.get("triaged") or {}).values())
    triage = [l for l in log if " triaged " in l]
    ms = [int(m.group(1)) for m in (re.search(r" ms=(\d+)", l) for l in triage) if m]
    sev = {}
    for e in entries:
        sev[e.get("severity", "?")] = sev.get(e.get("severity", "?"), 0) + 1
    return {
        "log": log,
        "triage": triage,
        "issues": len(entries),
        "sweeps": state.get("sweep", 0),
        "first": log[0][:19] if log else "?",
        "last": log[-1][:19] if log else "?",
        "first_triage": triage[0][:19] if triage else "?",
        "last_triage": triage[-1][:19] if triage else "?",
        "mean_s": (sum(ms) / len(ms) / 1000) if ms else 0,
        "median_s": (sorted(ms)[len(ms) // 2] / 1000) if ms else 0,
        "max_s": (max(ms) / 1000) if ms else 0,
        "dupes": sum(1 for e in entries if e.get("duplicate_of") is not None),
        "repro": sum(1 for e in entries if e.get("needs_repro") is True),
        "lowconf": sum(1 for e in entries if float(e.get("confidence", 1)) < 0.5),
        "sev": sev,
    }


def wrap(draw, text, font, width):
    words = text.split(" ")
    lines, cur = [], ""
    for w in words:
        probe = (cur + " " + w).strip()
        if draw.textlength(probe, font=font) <= width:
            cur = probe
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


class Frame:
    """One rendered still: a title bar, a body of lines, and a caption."""

    def __init__(self, title=None, caption=None, chrome="terminal"):
        self.img = Image.new("RGB", (W, H), BG)
        self.d = ImageDraw.Draw(self.img)
        self.chrome = chrome
        self.title_font = f(SANS_B, 30)
        self.body_mono = f(MONO, 27)
        self.body_sans = f(SANS, 34)
        self.caption_font = f(SANS, 30)
        if title:
            self.d.rectangle([0, 0, W, 84], fill=PANEL)
            for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
                self.d.ellipse([34 + i * 34, 32, 52 + i * 34, 50], fill=c)
            self.d.text((170, 26), title, font=self.title_font, fill=FG)
        if caption:
            self.caption(caption)

    def caption(self, text):
        self.d.rectangle([0, H - 150, W, H], fill=(8, 11, 15))
        lines = wrap(self.d, text, self.caption_font, W - 160)
        y = H - 150 + (150 - len(lines) * 40) // 2
        for line in lines:
            self.d.text((80, y), line, font=self.caption_font, fill=(230, 237, 243))
            y += 40

    def line(self, y, text, color=FG, font=None, x=80):
        self.d.text((x, y), text, font=font or self.body_mono, fill=color)


def color_for(line):
    if " triaged " in line:
        return GREEN
    if "resumed" in line:
        return YELLOW
    if "heartbeat" in line:
        return DIM
    if "sweep start" in line or "sweep done" in line:
        return BLUE
    if "shift started" in line or "index loaded" in line:
        return PURPLE
    return FG


def build_scenes(s):
    scenes = []

    # 1. Title
    scenes.append({
        "seconds": 9,
        "render": lambda: title_frame(),
    })

    # 2. The problem
    scenes.append({
        "seconds": 20,
        "render": lambda: text_scene(
            "the chore",
            [
                ("Every repository has a queue of issues nobody has time to read.", FG),
                ("", FG),
                ("Triage is the boring part: what is this, is it a duplicate,", DIM),
                ("does it have enough information, what do we say back.", DIM),
                ("", FG),
                ("It is exactly the work that should happen while nobody is awake.", FG),
            ],
            "Nightsweep triages a public repository overnight and leaves a report you can act on in the morning.",
        ),
    })

    # 3. The crew
    scenes.append({
        "seconds": 22,
        "render": lambda: text_scene(
            "the crew  ·  one Omega agent per issue",
            [
                ("$ cat src/crew.mjs", DIM),
                ("tools: similar_issues · repro_signals · repo_labels", BLUE),
                ("", FG),
                ("It may only use labels that exist in the repo.", FG),
                ("A reply that is not valid JSON becomes needs-triage, confidence 0,", DIM),
                ("rather than being quietly accepted.", DIM),
                ("", FG),
                ("It never writes to the repository: it proposes, a human applies.", GREEN),
            ],
            "Three tools, one strict JSON verdict, and no write credential during the shift.",
        ),
    })

    # 4. The shift running: real log
    lines = s["log"]
    pick = []
    if lines:
        head = lines[:3]
        tri = [l for l in lines if " triaged " in l]
        mid = tri[:: max(1, len(tri) // 16)][:16]
        tail = [l for l in lines[-2:]]
        seen = set()
        for l in head + mid + tail:
            if l not in seen:
                seen.add(l)
                pick.append(l)
    scenes.append({
        "seconds": 40,
        "frames": lambda: terminal_scene("runs/night-shift-v3.log  ·  the real run", pick,
                                         "Every step is a line: IST timestamp, issue, tools called, verdict, duration.", seconds=40),
    })

    # 5. Pull the plug
    plug = read(os.path.join(ROOT, "runs/pull-the-plug.log")).strip().split("\n")
    plug = [l for l in plug if l][:16]
    if not plug:
        plug = ["(pull-the-plug log not present)"]
    scenes.append({
        "seconds": 26,
        "frames": lambda: terminal_scene("kill -9 mid-sweep, then start it again", plug,
                                         "State is checkpointed after every issue with an atomic write, so it resumes at the first untriaged issue.", seconds=26),
    })

    # 6. Morning report
    rep = read(os.path.join(ROOT, "reports/morning-report.md")).strip().split("\n")[:16]
    scenes.append({
        "seconds": 24,
        "frames": lambda: terminal_scene("reports/morning-report.md", rep,
                                         "What happened, what needs a human, and every issue in a table.", seconds=24),
    })

    # 7. Numbers
    def numbers():
        fr = Frame("the run, in numbers")
        big = f(SANS_B, 96)
        mid = f(SANS, 32)
        rows = [
            (f"{s['issues']}", "issues triaged"),
            (f"{s['sweeps']}", "sweeps"),
            (f"{s['mean_s']:.0f}s", "mean per issue"),
            (f"{s['dupes']}", "duplicate candidates"),
        ]
        x = 110
        for value, label in rows:
            fr.d.text((x, 300), value, font=big, fill=GREEN)
            fr.d.text((x, 430), label, font=mid, fill=DIM)
            x += 440
        fr.d.text((110, 540), f"log {s['first'][11:]} to {s['last'][11:]}  ·  first issue {s['first_triage'][11:]}  ·  last {s['last_triage'][11:]}",
                  font=mid, fill=FG)
        fr.d.text((110, 600), f"severity  high {s['sev'].get('high', 0)}  ·  medium {s['sev'].get('medium', 0)}  ·  low {s['sev'].get('low', 0)}",
                  font=mid, fill=FG)
        fr.d.text((110, 660), f"{s['repro']} need more information  ·  {s['lowconf']} below 50% confidence",
                  font=mid, fill=FG)
        fr.caption("qwen2.5:3b on a free 4-CPU GitHub runner. No API key, no account, no card.")
        return fr.img

    scenes.append({"seconds": 18, "render": numbers})

    # 8. Honest limits + link
    scenes.append({
        "seconds": 17,
        "render": lambda: text_scene(
            "what it is not",
            [
                ("It proposes labels and replies; it does not apply them.", FG),
                ("It is a 3B model on four shared cores: good enough to sort a queue,", DIM),
                ("not a maintainer's judgement.", DIM),
                ("Earlier blocks of this run failed and their logs are still in the repo.", YELLOW),
                ("", FG),
                ("github.com/Developer-Parth/nightsweep", GREEN),
            ],
            "Built with Tirion, run on Omega. Read-only, crash-safe, and honest about its own failures.",
        ),
    })
    return scenes


def title_frame():
    fr = Frame(None)
    fr.d.text((110, 300), "Nightsweep", font=f(SANS_B, 130), fill=FG)
    fr.d.text((114, 460), "an overnight issue-triage crew", font=f(SANS, 52), fill=BLUE)
    fr.d.text((114, 560), "Night Shift · WeMakeDevs", font=f(SANS, 34), fill=DIM)
    fr.d.text((114, 610), "built with Tirion, run on Omega", font=f(SANS, 34), fill=DIM)
    fr.caption("Six hours of unattended triage on a free GitHub runner. No API key, no account, no card.")
    return fr.img


def text_scene(title, lines, caption):
    fr = Frame(title, caption)
    y = 190
    for text, color in lines:
        if text:
            fr.line(y, text, color, font=f(SANS, 40))
        y += 62
    return fr.img


def terminal_scene(title, lines, caption, seconds=30, hold=4.0):
    """Reveal the lines one at a time, like a terminal filling up."""
    longest = max((len(l) for l in lines), default=80)
    # DejaVu Sans Mono advances 0.602em; fit the longest real line in 1800px.
    size = int(min(27, max(16, 1800 / (0.602 * max(1, longest)))))
    mono = f(MONO, size)
    step = int(size * 1.62)
    per_line = max(0.4, (seconds - hold) / max(1, len(lines)))
    out = []
    for i in range(1, len(lines) + 1):
        fr = Frame(title, caption)
        y = 130
        for text in lines[:i]:
            fr.line(y, text, color_for(text), font=mono, x=48)
            y += step
        out.append((fr.img, per_line))
    if out:
        out[-1] = (out[-1][0], hold)
    return out


def main():
    stage = sys.argv[1] if len(sys.argv) > 1 else "frames"
    tmp = "/tmp/demo-build"
    if stage == "frames":
        s = stats()
        scenes = build_scenes(s)
        shutil.rmtree(tmp, ignore_errors=True)
        os.makedirs(tmp, exist_ok=True)
        idx = 0
        for si, sc in enumerate(scenes):
            frames = sc["frames"]() if "frames" in sc else [(sc["render"](), sc["seconds"])]
            segdir = os.path.join(tmp, f"s{si:02d}")
            os.makedirs(segdir, exist_ok=True)
            concat = []
            for img, dur in frames:
                path = os.path.join(segdir, f"f{idx:05d}.png")
                img.save(path)
                concat.append(f"file '{path}'\nduration {dur}")
                idx += 1
            concat.append(f"file '{os.path.join(segdir, f'f{idx-1:05d}.png')}'")
            with open(os.path.join(segdir, "list.txt"), "w") as fh:
                fh.write("\n".join(concat) + "\n")
            with open(os.path.join(segdir, "duration.txt"), "w") as fh:
                fh.write(str(sum(d for _, d in frames)))
            print(f"scene {si:02d}: {len(frames)} frames")
        print("frames written to", tmp)
        return

    if stage == "encode":
        segs = sorted(d for d in os.listdir(tmp) if d.startswith("s"))
        only = sys.argv[2:] if len(sys.argv) > 2 else segs
        for d in only:
            segdir = os.path.join(tmp, d)
            seg = os.path.join(tmp, f"{d}.mp4")
            dur = read(os.path.join(segdir, "duration.txt"), "10")
            subprocess.run([
                "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", os.path.join(segdir, "list.txt"),
                "-t", dur,
                "-vf", "scale=1280:720,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast",
                "-threads", "1", "-crf", "22", seg,
            ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            print("encoded", d)
        return

    if stage == "concat":
        segs = sorted(f for f in os.listdir(tmp) if f.startswith("s") and f.endswith(".mp4"))
        final_list = os.path.join(tmp, "all.txt")
        with open(final_list, "w") as fh:
            for seg in segs:
                fh.write(f"file '{os.path.join(tmp, seg)}'\n")
        subprocess.run([
            "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", final_list,
            "-c", "copy", "-movflags", "+faststart", OUT,
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print("wrote", OUT)


if __name__ == "__main__":
    main()
