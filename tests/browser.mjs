/**
 * Recette navigateur (Chromium sans écran, WebGL logiciel SwiftShader).
 * Prérequis : `npx playwright install chromium` puis `npm run build`.
 * Usage : npm run test:browser  [-- audio webgl fallback a11y touch stability]
 */
import { chromium, devices } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const URL_ = "file://" + resolve(process.argv.find((a) => a.endsWith(".html")) ?? "dist/index.html");
const only = process.argv.slice(2).filter((a) => !a.endsWith(".html"));
const GL = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "✓" : "✗"} ${name}${detail ? " — " + detail : ""}`); };

async function session(args, opts, query, fn) {
  const browser = await chromium.launch({ args });
  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 }, ...opts });
  const external = [], errors = [];
  context.on("request", (r) => { if (!/^(file|data|blob):/.test(r.url())) external.push(r.url()); });
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL_ + "?debug" + query);
  await page.waitForFunction(() => window.__riverlab?.world);
  try { await fn(page); } catch (e) { errors.push(String(e).slice(0, 300)); }
  check(`  aucune erreur JavaScript ni requête réseau`, !errors.length && !external.length, [...errors, ...external].join(" | "));
  await browser.close();
}
const G = (page, fn, arg) => page.evaluate(fn, arg);

const suites = {
  /** lecture réelle de l'enregistrement : dérive entre horloge audio, temps réel et science */
  async audio() {
    await session(["--autoplay-policy=no-user-gesture-required"], {}, "&2d", async (page) => {
      await page.getByRole("button", { name: /Visite guidée/ }).click();
      await page.waitForFunction(() => window.__riverlab.narrator.status === "playing" && window.__riverlabAudio.ctx?.state === "running", null, { timeout: 30000 });
      const sample = () => G(page, () => ({ pos: window.__riverlab.narrator.position, wall: performance.now() / 1000, audio: window.__riverlabAudio.ctx.currentTime, live: window.__riverlab.narrator.live, silent: window.__riverlab.narrator.isSilent }));
      const a = await sample();
      await page.waitForTimeout(8000);
      const b = await sample();
      const drift = Math.abs((b.pos - a.pos) - (b.wall - a.wall));
      check("audio réel : l'enregistrement est décodé et lu", b.live === 1 && b.pos > a.pos + 6 && !b.silent, `position ${b.pos.toFixed(2)} s`);
      check("audio réel : dérive position / temps réel < 0,25 s sur 8 s", drift < 0.25, `${(drift * 1000).toFixed(0)} ms`);
      // l'événement « rejet » du chapitre 2 doit se produire à son ancre (1,45 s)
      await G(page, () => { const g = window.__riverlab; g.guideAuto = false; g.goStep(1); window.__hit = null; const t = setInterval(() => { if (g.sim.sources.wastewater !== undefined) { window.__hit = g.narrator.position; clearInterval(t); } }, 10); });
      await page.waitForFunction(() => window.__hit !== null);
      const hit = await G(page, () => window.__hit);
      check("audio réel : le rejet apparaît à son repère (1,45 s, tolérance 0,15 s)", Math.abs(hit - 1.45) < 0.15, `observé à ${hit.toFixed(3)} s`);
      // chargement du processeur principal : la science rattrape la voix
      await page.waitForTimeout(1000);
      await G(page, () => { const end = performance.now() + 2500; while (performance.now() < end); });
      await page.waitForTimeout(400);
      const s = await G(page, () => ({ pos: window.__riverlab.narrator.position, t: window.__riverlab.sim.t }));
      const expected = 0.25 * Math.min(s.pos, 4.25) + 0; // vitesse 0,25 j/s jusqu'au repère « ville »
      check("audio réel : après 2,5 s de blocage, science alignée sur la voix", s.pos < 8.25 ? Math.abs(s.t - 0.25 * s.pos) < 0.15 : s.t >= expected, `voix ${s.pos.toFixed(2)} s, jour ${s.t.toFixed(2)}`);
      await page.keyboard.press("Space");
      const p0 = await sample();
      await page.waitForTimeout(1500);
      const p1 = await sample();
      check("audio réel : pause fige la voix", Math.abs(p1.pos - p0.pos) < 0.02 && p1.live === 0);
      await page.keyboard.press("Space");
      await page.waitForTimeout(1500);
      check("audio réel : reprise à la même position", (await sample()).pos - p1.pos > 1);
      for (let i = 0; i < 12; i++) await G(page, (i) => window.__riverlab.goStep(i), i);
      await page.waitForTimeout(600);
      check("audio réel : changements rapides de chapitre sans superposition", (await sample()).live === 1);
      await G(page, () => window.__riverlabAudio.ctx.suspend());
      await page.getByRole("button", { name: "Continuer avec les sous-titres" }).click();
      const q0 = await sample();
      await page.waitForTimeout(1500);
      check("audio suspendu : message de reprise puis mode sous-titres", (await sample()).pos > q0.pos + 0.8);
    });
  },

  /** les 12 chapitres d'affilée avec la vraie voix : écart de chaque événement à son repère */
  async tour() {
    await session(["--autoplay-policy=no-user-gesture-required"], {}, "&2d", async (page) => {
      const t0 = Date.now();
      await page.getByRole("button", { name: /Visite guidée/ }).click();
      await G(page, () => {
        const g = window.__riverlab; window.__events = []; const seen = new Set();
        setInterval(() => {
          for (const [kind, set] of [["pollute", g.sim.sources], ["action", g.sim.actions]]) for (const id of Object.keys(set)) {
            const key = g.guideStep + ":" + kind + ":" + id;
            if (!seen.has(key)) { seen.add(key); window.__events.push({ step: g.guideStep, kind, id, pos: g.narrator.position, silent: g.narrator.isSilent }); }
          }
        }, 15);
      });
      await page.waitForFunction(() => window.__riverlab.guideStep === 11 && window.__riverlab.narrator.status === "ended", null, { timeout: 330000 });
      const events = await G(page, () => window.__events);
      // repères d'événements (s dans le chapitre), issus de l'alignement mot à mot
      const cue = { "1:pollute:wastewater": 1.45, "4:action:step": 0.77, "4:action:wetland": 2.73, "6:action:physchem": 0.24, "6:action:dredge": 7.8, "7:pollute:oil": 1.14, "8:action:tank": 1.63, "8:action:booms": 3.17, "8:action:cleanup": 7.99, "9:action:tower": 11.04, "9:action:riparian": 11.04, "10:action:booms": 5.59, "10:action:cleanup": 5.59, "10:action:wastemgmt": 9.77 };
      const dev = Object.entries(cue).map(([k, t]) => { const e = events.find((x) => `${x.step}:${x.kind}:${x.id}` === k); return e ? Math.abs(e.pos - t) * 1000 : Infinity; });
      writeFileSync("/tmp/shots/tour.json", JSON.stringify({ seconds: (Date.now() - t0) / 1000, events, dev }, null, 1));
      check("visite complète : 12 chapitres enchaînés avec la voix", true, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
      check(`visite complète : ${dev.length} événements à leur repère (< 200 ms)`, dev.every((d) => d < 200), `écart moyen ${(dev.reduce((a, b) => a + b, 0) / dev.length).toFixed(0)} ms, maximal ${Math.max(...dev).toFixed(0)} ms`);
    });
  },

  async webgl() {
    await session(GL, {}, "", async (page) => {
      check("3D : la scène démarre", (await G(page, () => window.__riverlab.world.kind)) === "3d");
      await G(page, () => { const g = window.__riverlab; g.startLab("oil"); g.triggerPollution("oil"); g.sim.advance(4); g.toggleAction("booms"); });
      for (const q of ["eco", "standard", "cinema"]) {
        await page.getByRole("button", { name: "Menu des outils" }).click();
        await page.getByRole("combobox", { name: "Qualité d'affichage" }).selectOption(q);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(4000);
        const info = await G(page, () => ({ calls: document.querySelector(".stage").dataset.calls, tris: document.querySelector(".stage").dataset.tris }));
        check(`3D : profil ${q}`, Number(info.calls) > 0, `${info.calls} appels, ${info.tris} triangles`);
      }
      // mêmes résultats scientifiques quel que soit le profil (le moteur ne lit aucun réglage visuel)
      const before = await G(page, () => { const g = window.__riverlab; g.paused = true; return { t: g.sim.t, events: g.sim.events.length }; });
      await G(page, () => { window.__ext = window.__riverlab.world.renderer.getContext().getExtension("WEBGL_lose_context"); window.__ext.loseContext(); });
      await page.getByText("Affichage 3D interrompu").waitFor();
      await G(page, () => window.__ext.restoreContext());
      await page.getByText("Affichage 3D rétabli").waitFor();
      check("perte de contexte : restauration en 3D, état conservé", await G(page, (b) => window.__riverlab.world.kind === "3d" && window.__riverlab.sim.t === b.t && window.__riverlab.sim.events.length === b.events, before));
      await G(page, () => window.__riverlab.world.renderer.getContext().getExtension("WEBGL_lose_context").loseContext());
      await page.waitForFunction(() => window.__riverlab.world?.kind === "2d", null, { timeout: 40000 });
      check("perte de contexte définitive : bascule en 2D, état conservé", await G(page, (b) => window.__riverlab.sim.t === b.t && window.__riverlab.mode === "lab" && window.__riverlab.labKey === "oil", before));
    });
  },

  async fallback() {
    await session(["--disable-webgl", "--disable-3d-apis"], {}, "", async (page) => {
      check("WebGL désactivé : carte 2D automatique", (await G(page, () => window.__riverlab.world.kind)) === "2d");
      for (const p of ["wastewater", "metals", "waste", "oil", "thermal"]) {
        await G(page, (p) => window.__riverlab.startInvestigation(p), p);
        await page.getByRole("button", { name: "Commencer l'enquête" }).click();
        for (const st of ["A", "B"]) {
          await page.getByRole("button", { name: /Voir les stations/ }).click();
          await page.waitForTimeout(1500);
          await page.locator(`.hotspot[data-id="st:${st}"]`).click({ timeout: 20000 });
          await page.getByRole("button", { name: /Activer directement|remplir le flacon/ }).focus();
          await page.keyboard.down("Enter"); await page.waitForTimeout(1700); await page.keyboard.up("Enter");
          await page.locator(".inspect").getByRole("button", { name: "Fermer" }).click();
        }
        await G(page, (p) => { const g = window.__riverlab; g.pick("src:" + p); g.pick("src:" + (p === "oil" ? "waste" : "oil")); g.inspect = null; g.emit(); }, p);
        await page.getByRole("button", { name: /Poser mon diagnostic/ }).click();
        const label = { wastewater: /Eaux usées industrielles/, metals: /métaux lourds/, waste: /Déchets solides industriels/, oil: /Fuite d'hydrocarbures/, thermal: /Pollution thermique/ }[p];
        const proof = { wastewater: /DBO/, metals: /Métaux dissous/, waste: /Déchets \(indice\)/, oil: /Hydrocarbures \(indice\)/, thermal: /Température/ }[p];
        await page.locator(".modal").getByRole("button", { name: label }).click();
        await page.locator(".modal").getByRole("button", { name: proof }).click();
        const ok = await G(page, () => window.__riverlab.inv.solved);
        await G(page, (p) => { const g = window.__riverlab; const rec = { wastewater: ["step", "wetland"], metals: ["physchem", "dredge"], waste: ["wastemgmt", "booms", "cleanup"], oil: ["tank", "booms", "cleanup"], thermal: ["tower", "riparian"] }[p]; rec.forEach((a) => g.toggleAction(a)); g.skip(35); }, p);
        await page.getByRole("button", { name: /Rapport final/ }).click();
        const report = await page.locator(".modal").innerText();
        check(`2D, enquête complète à l'interface : ${p}`, ok && /Chronologie/i.test(report) && /Risques restants/i.test(report));
        await page.getByRole("button", { name: "✕ Fermer" }).click();
      }
      await G(page, () => window.__riverlab.startGuided());
      await page.waitForTimeout(1500);
      check("2D : narration et sous-titres", await page.locator(".subtitles").isVisible());
    });
  },

  async a11y() {
    await session([], {}, "&2d", async (page) => {
      await page.addScriptTag({ content: readFileSync("node_modules/axe-core/axe.min.js", "utf8") });
      const screens = {
        accueil: () => {},
        labo: () => { window.__riverlab.startLab("metals"); window.__riverlab.triggerPollution("metals"); },
        supervision: () => window.__riverlab.openTool("scada"),
        scanner: () => window.__riverlab.openTool("scanner"),
        experiences: () => { const g = window.__riverlab; g.tool = null; g.modal = "experiment"; g.emit(); },
        projection: () => { const g = window.__riverlab; g.modal = null; g.setProfessor(true); g.startGuided(); },
      };
      for (const [name, open] of Object.entries(screens)) {
        await G(page, open);
        await page.waitForTimeout(900);
        const v = await G(page, async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] })).violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((x) => `${x.id}(${x.nodes.length}) ${x.nodes[0].target}`));
        check(`accessibilité ${name} : aucune violation sérieuse (axe, WCAG A/AA)`, !v.length, v.join("; "));
      }
    });
  },

  async touch() {
    for (const [name, size] of [["téléphone portrait", { width: 390, height: 844 }], ["téléphone paysage", { width: 844, height: 390 }], ["tablette", { width: 820, height: 1180 }], ["projecteur 1920×1080", { width: 1920, height: 1080 }]]) {
      const touch = size.width < 1000;
      await session([], { ...(touch ? { ...devices["Pixel 7"] } : {}), viewport: size }, "&2d", async (page) => {
        const tap = (loc) => (touch ? loc.tap() : loc.click());
        await tap(page.getByRole("button", { name: /Laboratoire libre/ }));
        await G(page, () => { window.__riverlab.openTool("scanner"); });
        await tap(page.getByRole("button", { name: "Zone humide", exact: true }).last());
        await tap(page.getByRole("button", { name: "✕ Fermer" }));
        await tap(page.getByRole("button", { name: "Menu des outils" }));
        await tap(page.getByRole("button", { name: /Supervision industrielle/ }));
        await tap(page.getByRole("button", { name: /Hydrocarbures/ }).last());
        await tap(page.getByRole("button", { name: /Automatique/ }));
        await tap(page.getByRole("button", { name: "✕ Fermer" }));
        await tap(page.getByRole("button", { name: /Visite guidée/ }).first());
        await page.waitForTimeout(1500);
        const layout = await G(page, () => {
          const sub = document.querySelector(".subtitles span")?.getBoundingClientRect();
          return { overflow: document.documentElement.scrollWidth - innerWidth, sub: sub ? sub.top >= 0 && sub.bottom <= innerHeight && sub.right <= innerWidth + 1 : false };
        });
        check(`${name} (émulé) : commandes tactiles, sous-titres visibles, pas de débordement`, layout.sub && layout.overflow <= 0, JSON.stringify(layout));
        await page.screenshot({ path: `/tmp/shots/t-${size.width}x${size.height}.png` });
      });
    }
  },

  /** session prolongée : changements de mode, réinitialisations, chantiers, redimensionnements */
  async stability() {
    const minutes = Number(process.env.STABILITY_MIN ?? 30);
    await session(["--enable-precise-memory-info", "--js-flags=--expose-gc", ...GL], { viewport: { width: 800, height: 450 } }, "", async (page) => {
      const log = [], end = Date.now() + minutes * 60000;
      let n = 0;
      while (Date.now() < end) {
        await G(page, (n) => {
          const g = window.__riverlab, P = ["wastewater", "metals", "waste", "oil", "thermal"];
          const p = P[n % 5];
          if (n % 4 === 0) g.startGuided(), g.goStep(n % 12);
          else if (n % 4 === 1) { g.startInvestigation(p); g.inspect = null; g.takeSample("A"); }
          else if (n % 4 === 2) { g.startLab(n % 8 === 2 ? "free" : p); g.triggerPollution(p); g.toggleAction("booms"); g.toggleAction("step"); g.skip(30); g.reset(); g.triggerPollution(p); g.openTool(n % 3 ? "scanner" : "scada"); }
          else { g.startMission(p); g.toggleAction("tank"); g.skip(40); g.modal = null; g.home(); g.playIntro(); g.startLab("free"); }
        }, n);
        if (n % 7 === 0) await page.setViewportSize(n % 14 ? { width: 420, height: 700 } : { width: 800, height: 450 });
        await page.waitForTimeout(2500);
        if (n % 12 === 2) log.push(await G(page, (m) => { window.gc?.(); const w = window.__riverlab.world; return { min: m, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6), geo: w.renderer?.info.memory.geometries, tex: w.renderer?.info.memory.textures, nodes: document.getElementsByTagName("*").length }; }, +((minutes * 60000 - (end - Date.now())) / 60000).toFixed(1)));
        n++;
      }
      writeFileSync("/tmp/shots/stability.json", JSON.stringify({ minutes, actions: n, log }, null, 1));
      const a = log[1] ?? log[0], b = log.at(-1);
      check(`stabilité ${minutes} min, ${n} séquences : mémoire et ressources bornées`, b.heapMB < a.heapMB * 1.5 + 15 && b.geo <= a.geo + 40 && b.tex <= a.tex + 3, `début ${JSON.stringify(a)} fin ${JSON.stringify(b)}`);
    });
  },
};

for (const [name, run] of Object.entries(suites)) if (!only.length || only.includes(name)) { console.log(`\n── ${name}`); await run(); }
writeFileSync(`/tmp/shots/browser-${only.join("-") || "all"}.json`, JSON.stringify(results, null, 1));
process.exit(results.every((r) => r.ok) ? 0 : 1);
