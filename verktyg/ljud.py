#!/usr/bin/env python3
"""Build Ljuda ihop's stretched sounds from Malin's own recordings.

ElevenLabs (Malin) says words clearly but cannot hold a sound: "sssol" comes out as
"sol" and "bbb" as "baby". So every stretched line is cut from Malin's plain words:
a sound that can be held (s f h m l v o e) is stretched in place with rubberband;
a stop (b k t d g) cannot be held and is repeated instead ("b-b-boll", "katt-t-t").

The sources are in ord/: the twelve words and eight helpers (dag, gå, vas, e, o, fat, lam, mus),
each recorded once with Shipholm's `speak`, voice malin. The cut points below are read off those
files; a new recording needs new cut points. Run: python3 verktyg/ljud.py (needs numpy and ffmpeg).
"""
import json, os, subprocess, sys, tempfile
import numpy as np

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
ORD = os.path.join(HERE, "ord")
OUT = os.path.join(HERE, "..", "ljud")  # written under the names in ljud/lines.js
TMP = tempfile.mkdtemp()


def load(name):
    raw = subprocess.run(["ffmpeg", "-v", "quiet", "-i", os.path.join(ORD, name + ".mp3"),
                          "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float64) / 32768


def S(t):
    return int(round(t * SR))


def cut(a, t0, t1):
    return a[S(t0):S(t1)].copy()


def fade(x, fin=0.0, fout=0.0):
    x = x.copy()
    if fin:
        n = min(S(fin), len(x)); x[:n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    if fout:
        n = min(S(fout), len(x)); x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def stretch(x, target, grain=0.03, tol=0.008):
    """Stretch a steady piece to `target` seconds with WSOLA (pitch kept)."""
    N = S(grain); H = N // 2; T = S(tol)
    n_out = S(target)
    if len(x) < N + 2 * T + H:  # a short piece: smaller grains instead of copying it backwards
        N = max(len(x) // 3, S(0.012)); N -= N % 2; H = N // 2; T = N // 4
    win = np.hanning(N)
    if len(x) < N + 2 * T + H:
        x = np.concatenate([x, x[::-1], x])
    out = np.zeros(n_out + N); norm = np.zeros(n_out + N)
    rate = (len(x) - N - T) / max(n_out - N, 1)
    prev = 0
    for k in range(0, (n_out - N) // H + 2):
        o = k * H
        nominal = int(k * H * rate)
        if k == 0:
            pos = 0
        else:
            want = x[prev + H: prev + H + N]
            best, pos = -1e18, nominal
            for d in range(-T, T + 1, 4):
                c = nominal + d
                if c < 0 or c + N > len(x) or len(want) < N:
                    continue
                v = float(np.dot(x[c:c + N], want))
                if v > best:
                    best, pos = v, c
        pos = max(0, min(pos, len(x) - N))
        out[o:o + N] += x[pos:pos + N] * win; norm[o:o + N] += win
        prev = pos
    y = out[:n_out] / np.maximum(norm[:n_out], 1e-3)
    return y


def join(*parts, xf=0.012):
    """Join pieces with short equal-power crossfades."""
    out = parts[0]
    n = S(xf)
    for p in parts[1:]:
        if len(out) < n or len(p) < n:
            out = np.concatenate([out, p]); continue
        a, b = out[-n:], p[:n]
        w = np.linspace(0, np.pi / 2, n)
        out = np.concatenate([out[:-n], a * np.cos(w) + b * np.sin(w), p[n:]])
    return out


def gap(t):
    return np.zeros(S(t))


def level(x, ref):
    """Match the RMS of x's loud part to ref's loud part."""
    def loud(y):
        f = np.array([np.sqrt((y[i:i + 1024] ** 2).mean()) for i in range(0, max(1, len(y) - 1024), 512)])
        f = f[f > f.max() * 0.25] if len(f) else f
        return f.mean() if len(f) else 1e-9
    return x * (loud(ref) / max(loud(x), 1e-9))


W = {n: load(n) for n in "sol maane boll fisk hund katt taag bok loev bil ko hatt".split()}
X = {n: load(n) for n in "x_dag x_gaa x_vas x_e x_o x_fat x_lam x_mus".split()}

HOLD = 0.45      # a held sound inside a word
ALONE = 0.60     # a held sound on its own


def held_first(a, c0, c1, hold=HOLD):
    """Stretch the held sound [c0, c1] at the start of a word."""
    m = (c1 - c0) * 0.15
    return join(cut(a, 0, c0 + m), stretch(cut(a, c0 + m, c1 - m), hold), cut(a, c1 - m, len(a) / SR))


def held_last(a, c0, c1, end=None, hold=HOLD, gain=1.0):
    """Stretch the held sound [c0, c1] at the end of a word (gain lifts a weak ending)."""
    m = (c1 - c0) * 0.15
    end = end or len(a) / SR
    return join(cut(a, 0, c0 + m), gain * stretch(cut(a, c0 + m, c1 - m), hold), gain * fade(cut(a, c1 - m, end), fout=0.06))


def stop_piece(a, on, vowel, extra=0.03):
    """A stop's burst with just a breath of the vowel after it."""
    return fade(cut(a, on, vowel + extra), fin=0.004, fout=0.025)


def stop_first(a, on, vowel, extra=0.05):
    """k, t: extra=0 – only the puff of air, so the child hears k-k-katt, not ka-ka-katt.
    b is voiced: without a breath of the vowel it is not heard at all."""
    p = stop_piece(a, on, vowel, extra)
    if not extra:
        p = match(p, a, 0.5)   # a puff alone is faint next to the word – lift it
    return np.concatenate([p, gap(0.10), p, gap(0.10), cut(a, on, len(a) / SR)])


def peak(x):
    f = [np.sqrt((x[i:i + 2205] ** 2).mean()) for i in range(0, max(1, len(x) - 2205), 441)]
    return max(f) if f else 1e-9


def match(x, ref, ratio):
    """Scale x so its loudest 50 ms is `ratio` of ref's loudest 50 ms."""
    return x * (peak(ref) * ratio / max(peak(x), 1e-9))


def stop_last(a, end_of_word, b0, b1):
    p = match(fade(cut(a, b0, b1), fin=0.004, fout=0.02), a, 0.35)
    return np.concatenate([cut(a, 0, end_of_word), gap(0.12), p, gap(0.12), p])


def alone_held(a, c0, c1, t=ALONE):
    m = (c1 - c0) * 0.15
    return fade(stretch(cut(a, c0 + m, c1 - m), t), fin=0.05, fout=0.08)


def alone_stop(a, on, vowel):
    p = stop_piece(a, on, vowel, 0.02)
    return np.concatenate([p, gap(0.16), p, gap(0.16), p])


L = {}
w = W
# first sound held
L["sssol"] = held_first(w["sol"], 0.00, 0.11)
L["mmmåne"] = held_first(w["maane"], 0.02, 0.10)
L["fffisk"] = join(fade(stretch(cut(X["x_fat"], 0.02, 0.09), HOLD), fin=0.03), cut(w["fisk"], 0.10, len(w["fisk"]) / SR))
L["hhhund"] = join(match(fade(stretch(cut(w["hatt"], 0.03, 0.11), HOLD), fin=0.03), w["hund"], 0.35), cut(w["hund"], 0.10, len(w["hund"]) / SR))
L["lllöv"] = held_first(w["loev"], 0.00, 0.10)
L["hhhatt"] = held_first(w["hatt"], 0.01, 0.13)
# first sound a stop
L["bbboll"] = stop_first(w["boll"], 0.065, 0.14)
L["kkkatt"] = stop_first(w["katt"], 0.065, 0.108, 0)
L["tttåg"] = stop_first(w["taag"], 0.065, 0.12, 0)
L["bbbok"] = stop_first(w["bok"], 0.065, 0.11)
L["bbbil"] = stop_first(w["bil"], 0.075, 0.11)
L["kkko"] = stop_first(w["ko"], 0.08, 0.145, 0)
# last sound held
L["sollll"] = held_last(w["sol"], 0.22, 0.32, 0.36)
L["måneeee"] = held_last(w["maane"], 0.30, 0.39, 0.41, gain=1.8)
L["bolllll"] = held_last(w["boll"], 0.19, 0.33, 0.46)
L["lövvvv"] = join(cut(w["loev"], 0, 0.33), match(fade(stretch(cut(X["x_vas"], 0.03, 0.085), HOLD), fout=0.08), w["loev"], 0.5))
L["billll"] = join(cut(w["bil"], 0, 0.25), match(fade(stretch(cut(w["loev"], 0.015, 0.09), HOLD), fout=0.08), w["bil"], 0.55))
L["koooo"] = held_last(w["ko"], 0.08, 0.31, 0.34, hold=0.55)
# last sound a stop
L["fiskkkk"] = stop_last(w["fisk"], 0.47, 0.40, 0.47)
L["hundddd"] = stop_last(w["hund"], 0.46, 0.38, 0.46)
L["kattttt"] = stop_last(w["katt"], 0.41, 0.32, 0.41)
L["tågggg"] = stop_last(w["taag"], 0.46, 0.38, 0.46)
L["bokkkk"] = stop_last(w["bok"], 0.42, 0.33, 0.42)
L["hattttt"] = stop_last(w["hatt"], 0.48, 0.36, 0.48)
# sounds on their own
L["sss"] = alone_held(X["x_mus"], 0.23, 0.42)
L["mmm"] = alone_held(X["x_mus"], 0.01, 0.19)
L["fff"] = alone_held(X["x_fat"], 0.01, 0.10)
L["hhh"] = alone_held(w["hatt"], 0.01, 0.13)
L["lll"] = alone_held(w["loev"], 0.005, 0.095)
L["vvv"] = alone_held(X["x_vas"], 0.03, 0.085)
L["ooo"] = alone_held(X["x_o"], 0.03, 0.31, 0.7)
L["eee"] = alone_held(X["x_e"], 0.02, 0.29, 0.7)
L["bbb"] = alone_stop(w["boll"], 0.065, 0.14)
L["kkk"] = alone_stop(w["katt"], 0.065, 0.12)
L["ttt"] = alone_stop(w["taag"], 0.065, 0.12)
L["ddd"] = alone_stop(X["x_dag"], 0.075, 0.10)
L["ggg"] = alone_stop(X["x_gaa"], 0.09, 0.13)

_t = open(os.path.join(OUT, "lines.js"), encoding="utf-8").read()
lines = json.loads(_t[_t.index("{"):_t.rindex("}") + 1])
for text, x in L.items():
    x = np.concatenate([gap(0.03), x, gap(0.08)])
    raw = os.path.join(TMP, "a.raw")
    (np.clip(x, -1, 1) * 32767).astype(np.int16).tofile(raw)
    name = lines.get(text, text)
    subprocess.run(["ffmpeg", "-v", "quiet", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", raw,
                    "-af", "highpass=f=70,loudnorm=I=-18:TP=-1:LRA=11", "-ar", str(SR),
                    "-c:a", "libmp3lame", "-b:a", "128k", os.path.join(OUT, name + ".mp3")], check=True)
    print(name, text, "%.2fs" % (len(x) / SR))
