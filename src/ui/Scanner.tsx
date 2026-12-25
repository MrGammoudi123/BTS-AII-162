/** Scanner scientifique : coupe de la rivière dessinée UNIQUEMENT à partir des valeurs simulées. */
import { useState } from "react";
import { BASE_TEMP, cellOf, POS } from "../sim/model";
import type { Game } from "../game/Game";

const PLACES: [string, number][] = [["Amont (A)", POS.stationA], ["Rejets", 0.39], ["Aval (B)", POS.stationB], ["Cultures", POS.farm], ["Zone humide", POS.marsh], ["Estuaire (C)", POS.stationC]];
/** position pseudo-aléatoire stable */
const R = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const many = (n: number, max: number) => Array.from({ length: Math.max(0, Math.min(max, Math.round(n))) }, (_, i) => i);

export function Scanner({ game }: { game: Game }) {
  const [instruments, setInstruments] = useState(true);
  const s = game.scanPos, i = cellOf(s), f = game.sim.f;
  const T = BASE_TEMP + f.dT[i];
  const v = {
    dox: f.dox[i], bod: f.bod[i], path: f.path[i], metal: f.metal[i], sed: f.sed[i], oil: f.oil[i], bank: f.oilBank[i],
    wasteF: f.wasteF[i], wasteB: f.wasteB[i], microW: f.microW[i], micro: f.micro[i], bio: f.bio[i], dT: f.dT[i],
  };
  const stress = v.bio < 50 || v.dox < 5 || v.dT > 4;
  const murk = Math.max(0, Math.min(0.75, (v.bod - 2) / 18));
  const set = (x: number) => { game.scanPos = x; game.emit(); };

  const rows: [string, string, string, boolean][] = [
    ["Surface", "Nappe / déchets flottants", `${v.oil.toFixed(1)} / ${v.wasteF.toFixed(1)} (indices)`, v.oil > 2 || v.wasteF > 6],
    ["Colonne d'eau", "Oxygène dissous", `${v.dox.toFixed(1)} mg/L`, v.dox < 6],
    ["Colonne d'eau", "Température", `${T.toFixed(1)} °C`, v.dT > 2],
    ["Colonne d'eau", "DBO₅ / E. coli", `${v.bod.toFixed(1)} mg/L · ${v.path.toFixed(0)}/100 mL`, v.bod > 5 || v.path > 900],
    ["Colonne d'eau", "Métaux dissous (indicateur)", `${v.metal.toFixed(1)} µg/L`, v.metal > 10],
    ["Sédiments", "Métaux piégés / microplastiques", `${v.sed.toFixed(1)} / ${v.micro.toFixed(2)} (indices)`, v.sed > 8 || v.micro > 0.5],
    ["Berges", "Hydrocarbures / déchets échoués", `${v.bank.toFixed(1)} / ${v.wasteB.toFixed(1)} (indices)`, v.bank > 0.8 || v.wasteB > 5],
    ["Vivant", "Biodiversité locale", `${v.bio.toFixed(0)} /100`, v.bio < 70],
  ];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {PLACES.map(([label, x]) => <button key={label} className={`btn btn-sm ${Math.abs(x - s) < 0.01 ? "btn-primary" : ""}`} onClick={() => set(x)}>{label}</button>)}
      </div>
      <label className="block text-xs text-slate-300">Position de la coupe : source → mer
        <input type="range" min={0.02} max={0.97} step={0.01} value={s} className="w-full accent-cyan-400" onChange={(e) => set(Number(e.target.value))} />
      </label>
      <div className="flex gap-1" role="group" aria-label="Mode d'observation">
        <button className={`btn btn-sm flex-1 ${!instruments ? "btn-primary" : ""}`} aria-pressed={!instruments} onClick={() => setInstruments(false)}>👁 À l'œil nu</button>
        <button className={`btn btn-sm flex-1 ${instruments ? "btn-primary" : ""}`} aria-pressed={instruments} onClick={() => setInstruments(true)}>📡 Avec instruments</button>
      </div>
      <svg viewBox="0 0 400 240" className="w-full rounded-lg bg-[#bfe3f2]" role="img"
        aria-label={`Coupe de la rivière : oxygène ${v.dox.toFixed(1)} mg/L, température ${T.toFixed(1)} degrés, métaux ${v.metal.toFixed(0)} microgrammes par litre, biodiversité ${v.bio.toFixed(0)} sur 100`}>
        {/* berges */}
        <path d="M0 45 L60 55 L95 185 L0 240Z" fill="#7a8f4a" />
        <path d="M400 45 L340 55 L305 185 L400 240Z" fill="#7a8f4a" />
        {/* eau */}
        <path d="M60 60 L340 60 L305 185 L95 185Z" fill="#2b8fb8" />
        <path d="M60 60 L340 60 L305 185 L95 185Z" fill="#6d4b17" opacity={murk} />
        {instruments && <path d="M60 60 L340 60 L305 185 L95 185Z" fill="#ff4a2e" opacity={Math.min(0.55, v.dT / 14)} />}
        {/* lit et sédiments */}
        <path d="M95 185 L305 185 L400 240 L0 240Z" fill="#8a7452" />
        <path d="M95 185 L305 185 L400 240 L0 240Z" fill="#2a1c14" opacity={instruments ? Math.min(0.6, v.sed / 70) : 0.05} />
        {instruments && many(v.sed / 2, 45).map((k) => <rect key={`s${k}`} x={90 + R(k, 1) * 220} y={190 + R(k, 2) * 40} width="4" height="4" fill="#b6ff5a" transform={`rotate(45 ${92 + R(k, 1) * 220} ${192 + R(k, 2) * 40})`} />)}
        {instruments && many(v.micro * 8, 50).map((k) => <circle key={`m${k}`} cx={95 + R(k, 3) * 210} cy={188 + R(k, 4) * 30} r="1.6" fill="#ff8ae2" />)}
        {/* oxygène, métaux, germes, microplastiques en suspension */}
        {instruments && many(v.dox * 3, 32).map((k) => <circle key={`o${k}`} cx={110 + R(k, 5) * 180} cy={70 + R(k, 6) * 105} r="4" fill="none" stroke="#e8fbff" strokeWidth="1.2" />)}
        {instruments && many(v.metal / 3, 55).map((k) => <path key={`me${k}`} d={`M${108 + R(k, 7) * 184} ${70 + R(k, 8) * 108}l3 3 -3 3 -3 -3z`} fill="#b6ff5a" />)}
        {instruments && many(v.path / 900, 40).map((k) => <ellipse key={`b${k}`} cx={108 + R(k, 9) * 184} cy={72 + R(k, 10) * 105} rx="3.5" ry="1.5" fill="#ffd98a" />)}
        {instruments && many(v.microW * 30, 30).map((k) => <circle key={`mw${k}`} cx={105 + R(k, 11) * 190} cy={70 + R(k, 12) * 110} r="1.5" fill="#ff8ae2" />)}
        {/* poissons : détresse = surface, ventre clair */}
        {many(v.bio / 16, 6).map((k) => {
          const x = 120 + R(k, 13) * 150, y = v.dox < 5 ? 68 + R(k, 14) * 8 : 95 + R(k, 14) * 70;
          return <g key={`f${k}`} transform={`translate(${x} ${y}) rotate(${stress ? -18 : 0})`} fill={stress ? "#c9b7a0" : "#ffb24d"}>
            <ellipse rx="11" ry="5.5" /><path d="M-9 0l-9 -6v12z" /><circle cx="6" cy="-1" r="1.2" fill="#14202a" /></g>;
        })}
        {v.bio > 45 && [0, 1, 2, 3].map((k) => <path key={k} d={`M${105 + k * 58} 185q-6 -16 3 -30`} stroke="#3f8f3a" strokeWidth="3" fill="none" />)}
        {/* surface */}
        <line x1="60" x2="340" y1="60" y2="60" stroke="#dff6ff" strokeWidth="2" />
        {v.oil > 0.3 && <rect x="66" y="57" width="268" height={Math.min(12, 2 + v.oil / 3)} rx="3" fill="#141019" opacity="0.92" />}
        {many(v.wasteF / 2, 14).map((k) => <rect key={`w${k}`} x={75 + R(k, 15) * 245} y={52 + R(k, 16) * 6} width="11" height="8" rx="2" fill={k % 2 ? "#ff8a5c" : "#eef3f5"} transform={`rotate(${R(k, 17) * 40 - 20} ${80 + R(k, 15) * 245} 56)`} />)}
        {/* berges souillées */}
        {v.bank > 0.3 && <><path d="M58 57l10 2 8 30 -7 1z" fill="#141019" opacity={Math.min(1, v.bank / 4)} /><path d="M342 57l-10 2 -8 30 7 1z" fill="#141019" opacity={Math.min(1, v.bank / 4)} /></>}
        {many(v.wasteB / 3, 16).map((k) => <rect key={`wb${k}`} x={k % 2 ? 22 + R(k, 18) * 36 : 345 + R(k, 18) * 36} y={46 + R(k, 19) * 12} width="9" height="6" rx="1.5" fill="#f08a63" />)}
        <text x="200" y="20" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0d2b3c">{instruments ? "Ce que mesurent les instruments" : "Ce que voit un promeneur"}</text>
        {instruments && <g fontSize="10" fill="#0d2b3c"><text x="10" y="35">○ O₂  ◆ métaux  ⬭ germes  ● microplastiques</text></g>}
        <text x="200" y="233" textAnchor="middle" fontSize="11" fill="#fff">lit et sédiments</text>
      </svg>
      {!instruments && (v.metal > 10 || v.sed > 8 || v.path > 900 || v.dox < 6 || v.dT > 2) &&
        <p className="rounded-lg bg-amber-300/15 p-2 text-sm text-amber-100">⚠ Transparent ne veut pas dire sain : des anomalies existent ici mais restent invisibles sans mesure.</p>}
      {instruments && (
        <table className="w-full text-xs tabular-nums">
          <caption className="sr-only">Valeurs simulées par compartiment</caption>
          <tbody>
            {rows.map(([zone, name, val, bad]) => (
              <tr key={name} className="border-t border-white/10">
                <td className="py-1 pr-2 text-slate-400">{zone}</td><td className="text-slate-200">{name}</td>
                <td className={`text-right ${bad ? "font-bold text-rose-300" : "text-white"}`}>{val}{bad ? " ▲" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-[11px] text-slate-400">Jour {game.sim.t.toFixed(1)} · coupe schématique, symboles illustratifs proportionnels aux valeurs simulées (pas un échantillon réel).</p>
    </div>
  );
}
