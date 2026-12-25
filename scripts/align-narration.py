#!/usr/bin/env python3
"""Aligne docs/NARRATION_FR_V2.md sur l'enregistrement réel et génère src/audio/narrationData.ts.

Usage : pip install faster-whisper && python3 scripts/align-narration.py
Les coupes sont placées AU MILIEU des silences mesurés entre deux paragraphes :
aucun mot prononcé ne peut donc être tronqué.
"""
import difflib, json, re, sys, unicodedata
from pathlib import Path
import numpy as np
import av
from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "assets/narration/RiverLab_Narration_AI_Studio.mp3"
CACHE = ROOT / "docs/narration-words.json"

# Expressions du script auxquelles sont accrochés les événements de la visite.
ANCHORS = {
    1: {"montagne": "De la montagne", "mer": "la mer", "usines": "relie les usines", "villes": "les villes",
        "farm": "les terres agricoles", "marsh": "les zones humides", "question": "Mais que se passe"},
    2: {"rejet": "rejette maintenant", "panache": "Observez le panache", "courant": "avec le courant",
        "ville": "traverse les zones", "littoral": "atteindre le littoral", "bilan": "La pollution n"},
    3: {"lens": "vue oxygène", "bacteries": "les bactéries", "critique": "Le point le plus", "poissons": "les poissons"},
    4: {"sante": "la santé humaine", "cultures": "les cultures", "peche": "de la pêche", "tourisme": "les touristes",
        "meme": "Toutes ces activités"},
    5: {"station": "une station", "marais": "un marais", "graphique": "Sur le graphique", "bio": "Cependant"},
    6: {"metaux": "les métaux lourds", "clair": "L eau semble", "analyses": "Les analyses", "saine": "Une eau claire"},
    7: {"traitement": "Le traitement", "sediments": "les sédiments", "dragage": "Un dragage", "boues": "les boues"},
    8: {"fuit": "fuit près", "nappe": "forment une nappe", "berges": "souillent les berges", "oxygene": "Cette couche"},
    9: {"stop": "arrête d abord", "barrages": "Des barrages flottants", "recup": "récupèrent le produit",
        "nettoie": "nettoient les berges", "limite": "Ces mêmes barrages"},
    10: {"rejet": "Une usine rejette", "oxygene": "La hausse de température", "tour": "Une tour"},
    11: {"courant": "par le courant", "berges": "s accumulent", "mer": "atteindre la mer", "collecte": "On peut les collecter",
         "micro": "microplastiques", "priorite": "La priorité"},
    12: {"cinq": "cinq pollutions", "illustratif": "Les résultats", "idee": "Retenons", "prevenir": "prévenir la pollution"},
}

def norm(text):
    text = unicodedata.normalize("NFD", text.lower().replace("œ", "oe"))
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = text.replace("cinq", "5")
    return re.findall(r"[a-z0-9]+", text)

def decode():
    c = av.open(str(AUDIO)); s = c.streams.audio[0]; rate = s.rate
    r = av.AudioResampler(format="flt", layout="mono", rate=rate)
    out = [o.to_ndarray().reshape(-1) for f in c.decode(s) for o in r.resample(f)]
    return np.concatenate(out), rate

def transcribe():
    if CACHE.exists():
        return json.loads(CACHE.read_text())
    m = WhisperModel("small", device="cpu", compute_type="int8")
    segs, _ = m.transcribe(str(AUDIO), language="fr", word_timestamps=True, beam_size=5)
    words = [{"w": w.word.strip(), "s": round(float(w.start), 3), "e": round(float(w.end), 3)} for g in segs for w in g.words]
    CACHE.write_text(json.dumps(words, ensure_ascii=False))
    return words

def silences(x, sr):
    hop = sr // 100
    db = np.array([20 * np.log10(np.sqrt((x[i:i + hop] ** 2).mean()) + 1e-9) for i in range(0, len(x), hop)])
    runs, i = [], 0
    while i < len(db):
        if db[i] < -45:
            j = i
            while j < len(db) and db[j] < -45: j += 1
            if j - i >= 30: runs.append((i / 100, j / 100))
            i = j
        else:
            i += 1
    return runs

doc = (ROOT / "docs/NARRATION_FR_V2.md").read_text()
blocks = re.findall(r"### (\d\d)\. .*?\n(.*?)(?=\n###|\n## |\Z)", doc, re.S)
paragraphs = [b.strip() for _, b in blocks]
assert len(paragraphs) == 12

x, sr = decode()
duration = len(x) / sr
words = transcribe()

# mots transcrits -> jetons horodatés
heard = []
for w in words:
    toks = norm(w["w"])
    for k, t in enumerate(toks):
        step = (w["e"] - w["s"]) / len(toks)
        heard.append((t, w["s"] + k * step, w["s"] + (k + 1) * step))
script = [(t, p) for p, text in enumerate(paragraphs) for t in norm(text)]
sm = difflib.SequenceMatcher(a=[t for t, _ in script], b=[h[0] for h in heard], autojunk=False)
times = [None] * len(script)
matched = 0
for op, i1, i2, j1, j2 in sm.get_opcodes():
    if op == "equal":
        for k in range(i2 - i1): times[i1 + k] = heard[j1 + k][1:]
        matched += i2 - i1
    elif op == "replace":  # orthographe entendue différente : interpolation dans la même plage
        a, b = heard[j1][1], heard[j2 - 1][2]
        for k in range(i2 - i1):
            times[i1 + k] = (a + (b - a) * k / (i2 - i1), a + (b - a) * (k + 1) / (i2 - i1))
for i in range(len(times)):
    if times[i] is None: times[i] = times[i - 1]
ratio = matched / len(script)
print(f"durée {duration:.2f}s — {ratio:.1%} des mots du script retrouvés à l'identique")
assert ratio > 0.9, "transcription trop éloignée du script"

# bornes : dernier mot du paragraphe p / premier mot du paragraphe p+1, puis milieu du silence entre les deux
first, last = {}, {}
for i, (_, p) in enumerate(script):
    first.setdefault(p, i); last[p] = i
runs = silences(x, sr)
cuts = [0.0]
for p in range(11):
    end_w, next_w = times[last[p]][1], times[first[p + 1]][0]
    cand = [r for r in runs if r[1] > end_w - 0.6 and r[0] < next_w + 0.6]
    assert cand, f"pas de silence entre les paragraphes {p + 1} et {p + 2}"
    a, b = max(cand, key=lambda r: r[1] - r[0])
    cuts.append(round((a + b) / 2, 2))
    print(f"coupe {p + 1:2d}|{p + 2:<2d} à {cuts[-1]:7.2f}s  (silence {a:.2f}-{b:.2f})")
cuts.append(round(duration, 3))

segments = []
for p, text in enumerate(paragraphs):
    start, end = cuts[p], cuts[p + 1]
    text = text.replace("’", "’")
    sentences = [s.strip() for s in re.split(r"(?<=[.?!])\s+", text) if s.strip()]
    # sous-titres courts : les longues phrases sont coupées à la virgule la plus centrale
    short = []
    for s in sentences:
        commas = [m.end() for m in re.finditer(r",", s) if 30 <= m.end() <= len(s) - 25]
        if len(s) > 100 and commas:
            k = min(commas, key=lambda c: abs(c - len(s) / 2))
            short += [s[:k].strip(), s[k:].strip()]
        else:
            short.append(s)
    sentences = short
    cues, idx = [], first[p]
    for s in sentences:
        n = len(norm(s))
        cues.append({"t": round(max(0, times[idx][0] - start - 0.1), 2), "text": s})
        idx += n
    cues[0]["t"] = 0
    anchors = {}
    toks = [t for t, _ in script[first[p]:last[p] + 1]]
    for name, phrase in ANCHORS[p + 1].items():
        q = norm(phrase)
        hit = next((i for i in range(len(toks)) if toks[i:i + len(q)] == q), None)
        if hit is None: sys.exit(f"ancre introuvable : {p + 1} {name} « {phrase} »")
        anchors[name] = round(max(0, times[first[p] + hit][0] - start), 2)
    segments.append({"start": start, "end": end, "cues": cues, "anchors": anchors,
                     "firstWord": round(times[first[p]][0], 2), "lastWord": round(times[last[p]][1], 2)})

out = ROOT / "src/audio/narrationData.ts"
out.parent.mkdir(exist_ok=True)
out.write_text(
    "// GÉNÉRÉ par scripts/align-narration.py à partir de l'enregistrement réel — ne pas éditer à la main.\n"
    "export type Cue = { t: number; text: string };\n"
    "export type Segment = { start: number; end: number; firstWord: number; lastWord: number; cues: Cue[]; anchors: Record<string, number> };\n\n"
    f"export const NARRATION_DURATION = {duration:.3f};\n\n"
    "export const SEGMENTS: Segment[] = " + json.dumps(segments, ensure_ascii=False, indent=1) + ";\n"
)
print("écrit", out)
