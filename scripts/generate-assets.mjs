import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(ROOT_DIR, "assets");
const SERVICES_ASSETS_DIR = path.join(ASSETS_DIR, "servicos");

const CHROME_PATH =
  process.env.CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

function readBase64Png(filePath) {
  const buf = fs.readFileSync(filePath);
  return `data:image/png;base64,${buf.toString("base64")}`;
}

async function launchChromeCdp(userDataDir) {
  if (!fs.existsSync(CHROME_PATH)) {
    throw new Error(`Chrome executable not found at: ${CHROME_PATH}`);
  }

  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ];

  const proc = spawn(CHROME_PATH, args, {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chrome DevTools URL. stderr=${stderrBuf}`));
    }, 15000);

    proc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });

    proc.once("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    proc.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Chrome exited prematurely with code ${code}. stderr=${stderrBuf}`));
    });
  });

  const ws = new globalThis.WebSocket(wsUrl);
  let wsClosed = false;
  let nextId = 1;
  const pending = new Map();

  function rejectAllPending(reason) {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    for (const [id, entry] of pending.entries()) {
      clearTimeout(entry.timer);
      pending.delete(id);
      entry.reject(err);
    }
  }

  await new Promise((resolve, reject) => {
    const connectTimeout = setTimeout(() => {
      reject(new Error("Timed out waiting for CDP WebSocket open"));
    }, 10000);
    ws.addEventListener(
      "open",
      () => {
        clearTimeout(connectTimeout);
        resolve();
      },
      { once: true }
    );
    ws.addEventListener(
      "error",
      (err) => {
        clearTimeout(connectTimeout);
        reject(new Error(`CDP WebSocket error during connect: ${err?.message || "unknown"}`));
      },
      { once: true }
    );
    ws.addEventListener(
      "close",
      (event) => {
        clearTimeout(connectTimeout);
        wsClosed = true;
        reject(new Error(`CDP WebSocket closed during connect (code=${event.code})`));
      },
      { once: true }
    );
  });

  ws.addEventListener("close", (event) => {
    wsClosed = true;
    rejectAllPending(
      new Error(`CDP WebSocket closed unexpectedly (code=${event.code}, reason=${event.reason || "none"})`)
    );
  });

  ws.addEventListener("error", (event) => {
    rejectAllPending(
      new Error(`CDP WebSocket error: ${event?.message || "connection error"}`)
    );
  });

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      clearTimeout(entry.timer);
      pending.delete(msg.id);
      if (msg.error) {
        entry.reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
      } else {
        entry.resolve(msg.result);
      }
    }
  });

  function send(method, params = {}, sessionId = undefined, timeoutMs = 30000) {
    if (wsClosed || ws.readyState !== globalThis.WebSocket.OPEN) {
      return Promise.reject(new Error(`Cannot send CDP command "${method}": WebSocket is not open`));
    }
    const id = nextId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error(`CDP command "${method}" timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(err);
      }
    });
  }

  async function renderHtmlToPng({
    html,
    width,
    height,
    outPath,
    omitBackground = false,
    defaultBgRgba = { r: 7, g: 16, b: 36, a: 1 },
  }) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    try {
      const { sessionId } = await send("Target.attachToTarget", {
        targetId,
        flatten: true,
      });

      await send("Page.enable", {}, sessionId);
      await send(
        "Emulation.setDeviceMetricsOverride",
        {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        },
        sessionId
      );
      await send(
        "Emulation.setDefaultBackgroundColorOverride",
        { color: defaultBgRgba },
        sessionId
      );

      const { frameTree } = await send("Page.getFrameTree", {}, sessionId);
      await send(
        "Page.setDocumentContent",
        {
          frameId: frameTree.frame.id,
          html,
        },
        sessionId
      );

      await send(
        "Runtime.evaluate",
        {
          expression: `
            Promise.all(
              Array.from(document.images).map((img) =>
                img.complete ? img.decode().catch(() => {}) : new Promise((res) => {
                  img.onload = () => img.decode().catch(() => {}).finally(res);
                  img.onerror = res;
                })
              )
            ).then(() => (document.fonts ? document.fonts.ready : Promise.resolve()))
             .then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
          `,
          awaitPromise: true,
        },
        sessionId
      );

      const { data } = await send(
        "Page.captureScreenshot",
        {
          format: "png",
          fromSurface: true,
          captureBeyondViewport: false,
          omitBackground,
        },
        sessionId
      );

      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, Buffer.from(data, "base64"));
    } finally {
      await send("Target.closeTarget", { targetId }).catch(() => {});
    }
  }

  async function close() {
    try {
      await send("Browser.close", {}, undefined, 2000);
    } catch {
      // ignore
    }
    try {
      ws.close();
    } catch {
      // ignore
    }
    await new Promise((resolve) => {
      if (proc.exitCode !== null) return resolve();
      const t = setTimeout(() => {
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore
        }
        resolve();
      }, 3000);
      proc.once("exit", () => {
        clearTimeout(t);
        resolve();
      });
    });
  }

  return { renderHtmlToPng, close };
}

function favicon32Html(logoDataUri) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 32px; height: 32px; overflow: hidden; background: transparent; }
  .clip {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .clip img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.13);
    image-rendering: high-quality;
  }
</style></head>
<body>
  <div class="clip"><img src="${logoDataUri}" alt="MSM"></div>
</body>
</html>`;
}

function appleTouchIconHtml(logoDataUri) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: 180px;
    height: 180px;
    overflow: hidden;
    background: radial-gradient(circle at 30% 25%, #12295A 0%, #081228 78%);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .emblem {
    width: 158px;
    height: 158px;
    border-radius: 50%;
    overflow: hidden;
    box-shadow: 0 10px 26px rgba(2, 6, 20, 0.65), 0 0 0 1.5px rgba(56, 189, 248, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .emblem img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.13);
  }
</style></head>
<body>
  <div class="emblem"><img src="${logoDataUri}" alt="MSM"></div>
</body>
</html>`;
}

function wrapSceneHtml({ badge, title, subtitle, accentColor = "#2B7FFF", svgBody, extraCss = "" }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: 1200px;
    height: 675px;
    overflow: hidden;
    background: #071024;
    font-family: "Segoe UI", "Inter", Arial, sans-serif;
    color: #F8FAFC;
  }
  .canvas {
    position: relative;
    width: 1200px;
    height: 675px;
    background:
      radial-gradient(ellipse 68% 58% at 54% 44%, rgba(43, 127, 255, 0.22) 0%, rgba(13, 27, 62, 0) 70%),
      linear-gradient(135deg, #071024 0%, #0D1B3E 52%, #132852 100%);
    overflow: hidden;
  }
  .scene-svg {
    position: absolute;
    inset: 0;
    width: 1200px;
    height: 675px;
    display: block;
  }
  .hud-card {
    position: absolute;
    left: 44px;
    bottom: 36px;
    max-width: 470px;
    padding: 14px 18px 14px 16px;
    background: rgba(7, 16, 36, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-left: 3px solid ${accentColor};
    border-radius: 8px;
    backdrop-filter: blur(8px);
    box-shadow: 0 12px 30px rgba(2, 6, 20, 0.55);
  }
  .hud-badge {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: ${accentColor === "#DC2626" ? "#FCA5A5" : accentColor === "#F59E0B" ? "#FCD34D" : "#7DD3FC"};
    margin-bottom: 4px;
  }
  .hud-title {
    font-size: 19px;
    font-weight: 700;
    line-height: 1.2;
    color: #F8FAFC;
    letter-spacing: -0.01em;
  }
  .hud-sub {
    margin-top: 3px;
    font-size: 12.5px;
    font-weight: 500;
    color: #CBD5E1;
  }
  .watermark {
    position: absolute;
    right: 44px;
    bottom: 38px;
    padding: 7px 12px;
    border-radius: 6px;
    background: rgba(7, 16, 36, 0.7);
    border: 1px solid rgba(148, 163, 184, 0.18);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: rgba(226, 232, 240, 0.84);
  }
  ${extraCss}
</style>
</head>
<body>
  <div class="canvas">
    <svg class="scene-svg" viewBox="0 0 1200 675" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="minorGrid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.06)" stroke-width="1"/>
        </pattern>
        <pattern id="majorGrid" width="80" height="80" patternUnits="userSpaceOnUse">
          <rect width="80" height="80" fill="url(#minorGrid)"/>
          <path d="M 80 0 L 0 0 0 80" fill="none" stroke="rgba(148,163,184,0.11)" stroke-width="1"/>
        </pattern>
        <linearGradient id="steelLight" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#E2E8F0"/>
          <stop offset="35%" stop-color="#94A3B8"/>
          <stop offset="75%" stop-color="#475569"/>
          <stop offset="100%" stop-color="#1E293B"/>
        </linearGradient>
        <linearGradient id="steelHoriz" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="28%" stop-color="#CBD5E1"/>
          <stop offset="55%" stop-color="#64748B"/>
          <stop offset="82%" stop-color="#94A3B8"/>
          <stop offset="100%" stop-color="#1E293B"/>
        </linearGradient>
        <linearGradient id="steelDark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#475569"/>
          <stop offset="50%" stop-color="#1E293B"/>
          <stop offset="100%" stop-color="#0F172A"/>
        </linearGradient>
        <linearGradient id="blueSteel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#60A5FA"/>
          <stop offset="30%" stop-color="#2563EB"/>
          <stop offset="80%" stop-color="#1E3A8A"/>
          <stop offset="100%" stop-color="#0F172A"/>
        </linearGradient>
        <linearGradient id="amberGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FDE68A"/>
          <stop offset="30%" stop-color="#F59E0B"/>
          <stop offset="85%" stop-color="#B45309"/>
          <stop offset="100%" stop-color="#78350F"/>
        </linearGradient>
        <linearGradient id="redFireGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FCA5A5"/>
          <stop offset="22%" stop-color="#DC2626"/>
          <stop offset="75%" stop-color="#991B1B"/>
          <stop offset="100%" stop-color="#450A0A"/>
        </linearGradient>
        <linearGradient id="brassGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FEF08A"/>
          <stop offset="45%" stop-color="#D97706"/>
          <stop offset="100%" stop-color="#78350F"/>
        </linearGradient>
        <linearGradient id="floorGlow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(15, 23, 42, 0.15)"/>
          <stop offset="100%" stop-color="rgba(4, 9, 20, 0.88)"/>
        </linearGradient>
        <radialGradient id="spotBlue" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(56,189,248,0.28)"/>
          <stop offset="100%" stop-color="rgba(56,189,248,0)"/>
        </radialGradient>
        <radialGradient id="spotAmber" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(245,158,11,0.28)"/>
          <stop offset="100%" stop-color="rgba(245,158,11,0)"/>
        </radialGradient>
        <filter id="dropShadow" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#020617" flood-opacity="0.65"/>
        </filter>
        <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="5" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>
      <rect width="1200" height="675" fill="url(#majorGrid)"/>
      <rect x="0" y="470" width="1200" height="205" fill="url(#floorGlow)"/>
      <line x1="44" y1="470" x2="1156" y2="470" stroke="rgba(148,163,184,0.16)" stroke-width="1"/>
      ${svgBody}
    </svg>
    <div class="hud-card">
      <div class="hud-badge">${badge}</div>
      <div class="hud-title">${title}</div>
      <div class="hud-sub">${subtitle}</div>
    </div>
    <div class="watermark">MSM ENGENHARIA • CREA-RJ 1990105174</div>
  </div>
</body>
</html>`;
}

function buildNr12Html(heroDataUri) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 1200px; height: 675px; overflow: hidden; background: #071024; font-family: "Segoe UI", "Inter", Arial, sans-serif; color: #F8FAFC; }
  .wrap { position: relative; width: 1200px; height: 675px; overflow: hidden; }
  .bg { width: 1200px; height: 675px; object-fit: cover; object-position: center; display: block; filter: contrast(1.06) saturate(1.04); }
  .vignette {
    position: absolute; inset: 0;
    background:
      linear-gradient(180deg, rgba(7,16,36,0.34) 0%, rgba(7,16,36,0.08) 38%, rgba(7,16,36,0.18) 65%, rgba(7,16,36,0.78) 100%),
      radial-gradient(ellipse at center, transparent 58%, rgba(4,9,20,0.58) 100%);
  }
  svg.overlay { position: absolute; inset: 0; width: 1200px; height: 675px; }
  .hud-card {
    position: absolute; left: 44px; bottom: 36px; max-width: 500px;
    padding: 14px 18px 14px 16px;
    background: rgba(7, 16, 36, 0.84);
    border: 1px solid rgba(245, 158, 11, 0.35);
    border-left: 3px solid #F59E0B;
    border-radius: 8px;
    backdrop-filter: blur(8px);
    box-shadow: 0 12px 30px rgba(2, 6, 20, 0.65);
  }
  .hud-badge { font-size: 11px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #FCD34D; margin-bottom: 4px; }
  .hud-title { font-size: 19px; font-weight: 700; line-height: 1.2; color: #F8FAFC; }
  .hud-sub { margin-top: 3px; font-size: 12.5px; color: #CBD5E1; }
  .watermark {
    position: absolute; right: 44px; bottom: 38px;
    padding: 7px 12px; border-radius: 6px;
    background: rgba(7, 16, 36, 0.8);
    border: 1px solid rgba(148, 163, 184, 0.22);
    font-size: 11px; font-weight: 600; letter-spacing: 0.08em; color: #E2E8F0;
  }
</style></head>
<body>
  <div class="wrap">
    <img class="bg" src="${heroDataUri}" alt="NR-12">
    <div class="vignette"></div>
    <svg class="overlay" viewBox="0 0 1200 675" xmlns="http://www.w3.org/2000/svg">
      <!-- Corner registration marks -->
      <path d="M28 54 L28 28 L54 28 M1146 28 L1172 28 L1172 54 M28 621 L28 647 L54 647 M1146 647 L1172 647 L1172 621" fill="none" stroke="rgba(56,189,248,0.55)" stroke-width="2"/>
      <!-- Callout 1: HMI & E-Stop -->
      <circle cx="152" cy="245" r="26" fill="rgba(245,158,11,0.12)" stroke="#F59E0B" stroke-width="2" stroke-dasharray="5 3"/>
      <circle cx="152" cy="245" r="5" fill="#F59E0B"/>
      <polyline points="175,232 232,168 485,168" fill="none" stroke="#F59E0B" stroke-width="1.6"/>
      <rect x="225" y="136" width="268" height="30" rx="5" fill="rgba(7,16,36,0.9)" stroke="rgba(245,158,11,0.65)"/>
      <text x="237" y="155" fill="#FCD34D" font-size="11.5" font-weight="700" font-family="Segoe UI, Arial">PARADA DE EMERGÊNCIA • CAT. 3 / PLr d</text>
      <!-- Callout 2: Interlocked door switch -->
      <circle cx="578" cy="365" r="24" fill="rgba(56,189,248,0.12)" stroke="#38BDF8" stroke-width="2" stroke-dasharray="5 3"/>
      <circle cx="578" cy="365" r="5" fill="#38BDF8"/>
      <polyline points="598,350 650,295 885,295" fill="none" stroke="#38BDF8" stroke-width="1.6"/>
      <rect x="645" y="263" width="246" height="30" rx="5" fill="rgba(7,16,36,0.9)" stroke="rgba(56,189,248,0.65)"/>
      <text x="657" y="282" fill="#7DD3FC" font-size="11.5" font-weight="700" font-family="Segoe UI, Arial">INTERTRAVAMENTO • NBR ISO 14119</text>
      <!-- Callout 3: Safety fence / reach distance -->
      <rect x="735" y="160" width="98" height="72" rx="4" fill="none" stroke="#10B981" stroke-width="1.8" stroke-dasharray="4 3"/>
      <polyline points="833,190 890,140 1138,140" fill="none" stroke="#10B981" stroke-width="1.6"/>
      <rect x="884" y="108" width="258" height="30" rx="5" fill="rgba(7,16,36,0.9)" stroke="rgba(16,185,129,0.65)"/>
      <text x="896" y="127" fill="#6EE7B7" font-size="11.5" font-weight="700" font-family="Segoe UI, Arial">DISTÂNCIA SEGURA • NBR ISO 13857</text>
    </svg>
    <div class="hud-card">
      <div class="hud-badge">NR-12 • SEGURANÇA DE MÁQUINAS</div>
      <div class="hud-title">Apreciação de Riscos, Projeto e Laudo NR-12</div>
      <div class="hud-sub">NBR ISO 12100 • NBR 14153 • Manuais em Português • ART CREA-RJ</div>
    </div>
    <div class="watermark">MSM ENGENHARIA • CREA-RJ 1990105174</div>
  </div>
</body>
</html>`;
}

function getServiceSceneConfigs(heroDataUri) {
  return [
    {
      slug: "consultoria-em-manutencao",
      html: wrapSceneHtml({
        badge: "PPCM • RCM • GESTÃO DE ATIVOS",
        title: "Consultoria em Manutenção e Confiabilidade",
        subtitle: "ABNT NBR 5462 • ISO 55001 • SAE JA1011 • Indicadores MTBF / MTTR",
        accentColor: "#38BDF8",
        svgBody: `
          <ellipse cx="420" cy="488" rx="290" ry="26" fill="rgba(2,6,20,0.72)"/>
          <ellipse cx="890" cy="492" rx="210" ry="22" fill="rgba(2,6,20,0.72)"/>
          <circle cx="380" cy="310" r="240" fill="url(#spotBlue)"/>

          <!-- Bolted Steel Skid Baseplate -->
          <g filter="url(#dropShadow)">
            <polygon points="120,445 645,445 675,472 95,472" fill="url(#steelDark)" stroke="#475569" stroke-width="1.5"/>
            <rect x="95" y="472" width="580" height="16" rx="2" fill="#1E293B" stroke="#334155"/>
            <circle cx="122" cy="458" r="5" fill="#94A3B8"/><circle cx="385" cy="458" r="5" fill="#94A3B8"/><circle cx="648" cy="458" r="5" fill="#94A3B8"/>

            <!-- Electric Induction Motor -->
            <rect x="148" y="255" width="215" height="165" rx="14" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="1.5"/>
            <path d="M168 272 H345 M168 286 H345 M168 300 H345 M168 314 H345 M168 328 H345 M168 342 H345 M168 356 H345 M168 370 H345 M168 384 H345 M168 398 H345" stroke="rgba(191,219,254,0.35)" stroke-width="3"/>
            <rect x="122" y="268" width="32" height="138" rx="8" fill="url(#steelLight)" stroke="#94A3B8"/>
            <rect x="215" y="218" width="76" height="40" rx="5" fill="url(#steelDark)" stroke="#60A5FA"/>
            <rect x="166" y="418" width="42" height="28" fill="url(#steelLight)"/><rect x="302" y="418" width="42" height="28" fill="url(#steelLight)"/>

            <!-- Shaft + Coupling Guard + Laser Alignment Beam -->
            <rect x="363" y="324" width="110" height="28" fill="url(#steelLight)"/>
            <rect x="388" y="302" width="60" height="72" rx="6" fill="rgba(245,158,11,0.22)" stroke="#F59E0B" stroke-width="2" stroke-dasharray="4 3"/>
            <line x1="340" y1="338" x2="510" y2="338" stroke="#38BDF8" stroke-width="2.5" filter="url(#softGlow)"/>
            <rect x="372" y="254" width="136" height="24" rx="4" fill="rgba(7,16,36,0.9)" stroke="rgba(56,189,248,0.55)"/>
            <text x="380" y="270" fill="#7DD3FC" font-size="10.2" font-weight="700">ALINHAMENTO LASER</text>

            <!-- Centrifugal Pump -->
            <circle cx="545" cy="336" r="76" fill="url(#steelLight)" stroke="#94A3B8" stroke-width="2"/>
            <circle cx="545" cy="336" r="48" fill="url(#steelDark)" stroke="#64748B" stroke-width="1.5"/>
            <rect x="520" y="190" width="50" height="78" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <rect x="506" y="180" width="78" height="14" rx="3" fill="url(#steelLight)"/>
            <rect x="515" y="408" width="60" height="37" fill="url(#steelLight)"/>
            <!-- Vibration Sensor Probes -->
            <rect x="352" y="250" width="14" height="32" rx="2" fill="#F59E0B"/>
            <circle cx="359" cy="248" r="5" fill="#FDE68A" filter="url(#softGlow)"/>
            <path d="M359 243 C359 205 585 180 680 180" fill="none" stroke="#38BDF8" stroke-width="1.6" stroke-dasharray="5 4"/>
          </g>

          <!-- Ruggedized Reliability Analytics Tablet -->
          <g transform="translate(690, 96)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="445" height="350" rx="18" fill="#0F172A" stroke="#475569" stroke-width="4"/>
            <rect x="14" y="14" width="417" height="322" rx="10" fill="#071024" stroke="#1E3A8A" stroke-width="1.5"/>
            <!-- Header bar -->
            <rect x="26" y="26" width="393" height="34" rx="6" fill="#0D1B3E"/>
            <text x="38" y="47" fill="#7DD3FC" font-size="12.5" font-weight="700">TELEMETRIA RCM • ANÁLISE DE CONFIABILIDADE</text>
            <circle cx="398" cy="43" r="5" fill="#10B981"/>
            <!-- P-F Curve -->
            <rect x="26" y="72" width="248" height="150" rx="8" fill="rgba(15,23,42,0.85)" stroke="rgba(56,189,248,0.28)"/>
            <text x="38" y="92" fill="#94A3B8" font-size="11" font-weight="700">CURVA P-F DE DEGRADAÇÃO</text>
            <path d="M44 122 C118 122 152 130 185 158 C215 184 235 202 256 210" fill="none" stroke="#38BDF8" stroke-width="3"/>
            <circle cx="152" cy="134" r="5" fill="#10B981"/><text x="146" y="122" fill="#6EE7B7" font-size="11" font-weight="700">P</text>
            <circle cx="218" cy="186" r="5" fill="#F59E0B"/><text x="224" y="182" fill="#FCD34D" font-size="11" font-weight="700">78,4°C</text>
            <circle cx="256" cy="210" r="5" fill="#EF4444"/><text x="248" y="200" fill="#FCA5A5" font-size="11" font-weight="700">F</text>
            <!-- Thermal Hotspot Panel -->
            <rect x="286" y="72" width="133" height="150" rx="8" fill="rgba(15,23,42,0.85)" stroke="rgba(245,158,11,0.35)"/>
            <text x="298" y="92" fill="#94A3B8" font-size="11" font-weight="700">TERMOGRAFIA</text>
            <ellipse cx="352" cy="144" rx="42" ry="32" fill="url(#spotAmber)" stroke="#F59E0B" stroke-width="1.5"/>
            <circle cx="352" cy="144" r="14" fill="#F59E0B" opacity="0.8"/>
            <text x="304" y="196" fill="#FCD34D" font-size="12" font-weight="700">MANCAL: 78,4 °C</text>
            <text x="304" y="212" fill="#6EE7B7" font-size="11">NOMINAL: 41,2 °C</text>
            <!-- KPI Bars (MTBF / MTTR / OEE) -->
            <rect x="26" y="234" width="393" height="88" rx="8" fill="rgba(15,23,42,0.85)" stroke="rgba(148,163,184,0.2)"/>
            <text x="38" y="255" fill="#E2E8F0" font-size="11" font-weight="700">MTBF: 1.420 h (+38%)</text>
            <rect x="190" y="245" width="210" height="10" rx="5" fill="#1E293B"/><rect x="190" y="245" width="172" height="10" rx="5" fill="#10B981"/>
            <text x="38" y="280" fill="#E2E8F0" font-size="11" font-weight="700">MTTR: 2,4 h (-42%)</text>
            <rect x="190" y="270" width="210" height="10" rx="5" fill="#1E293B"/><rect x="190" y="270" width="96" height="10" rx="5" fill="#38BDF8"/>
            <text x="38" y="305" fill="#E2E8F0" font-size="11" font-weight="700">DISPONIBILIDADE: 98,6%</text>
            <rect x="190" y="295" width="210" height="10" rx="5" fill="#1E293B"/><rect x="190" y="295" width="202" height="10" rx="5" fill="#F59E0B"/>
          </g>
        `,
      }),
    },
    {
      slug: "refrigeracao-e-ar-condicionado",
      html: wrapSceneHtml({
        badge: "HVAC-R • PMOC • LEI 13.589/2018",
        title: "Refrigeração, Ar Condicionado e PMOC",
        subtitle: "ABNT NBR 16401 • ANVISA RE 09 • Laudos e Responsabilidade Técnica",
        accentColor: "#38BDF8",
        svgBody: `
          <ellipse cx="520" cy="492" rx="410" ry="26" fill="rgba(2,6,20,0.74)"/>
          <circle cx="480" cy="290" r="260" fill="url(#spotBlue)"/>

          <!-- Industrial Chiller Frame -->
          <g filter="url(#dropShadow)">
            <rect x="145" y="170" width="540" height="295" rx="12" fill="url(#steelDark)" stroke="#475569" stroke-width="2"/>
            <!-- Top Condenser Fans -->
            <rect x="175" y="135" width="185" height="35" rx="6" fill="url(#steelLight)" stroke="#94A3B8"/>
            <path d="M195 142 V163 M215 142 V163 M235 142 V163 M255 142 V163 M275 142 V163 M295 142 V163 M315 142 V163 M335 142 V163" stroke="#334155" stroke-width="3"/>
            <rect x="385" y="135" width="185" height="35" rx="6" fill="url(#steelLight)" stroke="#94A3B8"/>
            <path d="M405 142 V163 M425 142 V163 M445 142 V163 M465 142 V163 M485 142 V163 M505 142 V163 M525 142 V163 M545 142 V163" stroke="#334155" stroke-width="3"/>
            <path d="M210 132 C210 100 265 100 265 78 M290 132 C290 100 345 100 345 78 M440 132 C440 100 495 100 495 78" fill="none" stroke="#F59E0B" stroke-width="2.5" stroke-dasharray="6 4" opacity="0.75"/>

            <!-- Evaporator Insulated Barrel -->
            <rect x="175" y="335" width="445" height="92" rx="46" fill="url(#steelHoriz)" stroke="#38BDF8" stroke-width="2"/>
            <rect x="200" y="348" width="395" height="66" rx="33" fill="rgba(56,189,248,0.12)"/>
            <!-- Twin Helical Screw Compressors -->
            <rect x="205" y="215" width="165" height="86" rx="16" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="2"/>
            <rect x="405" y="215" width="165" height="86" rx="16" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="2"/>
            <circle cx="235" cy="258" r="24" fill="url(#steelLight)"/>
            <circle cx="435" cy="258" r="24" fill="url(#steelLight)"/>
            <!-- Refrigerant Copper/Brass Headers & Service Valves -->
            <path d="M370 258 H405 M288 301 V335 M488 301 V335" stroke="url(#brassGrad)" stroke-width="10" stroke-linecap="round"/>
            <circle cx="288" cy="318" r="9" fill="#F59E0B" stroke="#FEF08A"/>
            <circle cx="488" cy="318" r="9" fill="#F59E0B" stroke="#FEF08A"/>
            <!-- Electrical Control Panel on Chiller Right -->
            <rect x="592" y="195" width="76" height="190" rx="6" fill="#0F172A" stroke="#64748B" stroke-width="2"/>
            <rect x="605" y="212" width="50" height="38" rx="4" fill="#071024" stroke="#38BDF8"/>
            <text x="612" y="235" fill="#7DD3FC" font-size="11" font-weight="700">6,8 °C</text>
            <circle cx="618" cy="274" r="5" fill="#10B981"/><circle cx="640" cy="274" r="5" fill="#38BDF8"/>
            <!-- Side Service Valve Ports (Low & High Pressure) -->
            <rect x="683" y="314" width="12" height="16" rx="2" fill="url(#brassGrad)" stroke="#94A3B8" stroke-width="1"/>
            <circle cx="696" cy="322" r="5" fill="#38BDF8" stroke="#E2E8F0" stroke-width="1.5"/>
            <rect x="683" y="364" width="12" height="16" rx="2" fill="url(#brassGrad)" stroke="#94A3B8" stroke-width="1"/>
            <circle cx="696" cy="372" r="5" fill="#EF4444" stroke="#E2E8F0" stroke-width="1.5"/>
          </g>

          <!-- Manifold Gauge Set + PMOC Telemetry Card -->
          <g transform="translate(745, 115)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="380" height="340" rx="14" fill="rgba(15,23,42,0.92)" stroke="#334155" stroke-width="2"/>
            <text x="24" y="34" fill="#7DD3FC" font-size="12" font-weight="700" letter-spacing="1">MANÔMETRO &amp; PARÂMETROS PMOC</text>
            <!-- Low pressure blue gauge -->
            <circle cx="105" cy="128" r="62" fill="#071024" stroke="#38BDF8" stroke-width="5"/>
            <circle cx="105" cy="128" r="48" fill="none" stroke="rgba(56,189,248,0.35)" stroke-dasharray="4 4"/>
            <line x1="105" y1="128" x2="76" y2="96" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
            <circle cx="105" cy="128" r="6" fill="#E2E8F0"/>
            <text x="72" y="166" fill="#7DD3FC" font-size="14" font-weight="700">68 psi</text>
            <text x="68" y="210" fill="#94A3B8" font-size="11" font-weight="700">BAIXA PRESSÃO</text>
            <!-- High pressure red/amber gauge -->
            <circle cx="275" cy="128" r="62" fill="#071024" stroke="#EF4444" stroke-width="5"/>
            <circle cx="275" cy="128" r="48" fill="none" stroke="rgba(239,68,68,0.35)" stroke-dasharray="4 4"/>
            <line x1="275" y1="128" x2="306" y2="92" stroke="#F87171" stroke-width="3" stroke-linecap="round"/>
            <circle cx="275" cy="128" r="6" fill="#E2E8F0"/>
            <text x="240" y="166" fill="#FCA5A5" font-size="14" font-weight="700">245 psi</text>
            <text x="236" y="210" fill="#94A3B8" font-size="11" font-weight="700">ALTA PRESSÃO</text>
            <!-- Manifold bar + hoses connected to chiller service valves -->
            <rect x="85" y="226" width="210" height="22" rx="6" fill="url(#brassGrad)"/>
            <path d="M110 248 C110 315 20 330 -49 207" fill="none" stroke="#38BDF8" stroke-width="5" stroke-linecap="round"/>
            <path d="M270 248 C270 365 215 372 110 372 C-5 372 -35 350 -49 257" fill="none" stroke="#EF4444" stroke-width="5" stroke-linecap="round"/>
            <!-- Air quality metrics -->
            <rect x="18" y="268" width="344" height="50" rx="8" fill="#071024" stroke="rgba(16,185,129,0.45)"/>
            <text x="30" y="298" fill="#6EE7B7" font-size="11.6" font-weight="700">22,5 °C • 50% UR • CO₂ 620 ppm • CONFORME RE 09</text>
          </g>
        `,
      }),
    },
    {
      slug: "ventilacao-e-exaustao",
      html: wrapSceneHtml({
        badge: "ABNT NBR 14518 • NBR 16401 • NR-15",
        title: "Ventilação Industrial e Exaustão Mecânica",
        subtitle: "Coifas Inox, Dutos, Damper Corta-Fogo e Medição de Vazão",
        accentColor: "#38BDF8",
        svgBody: `
          <ellipse cx="600" cy="495" rx="460" ry="26" fill="rgba(2,6,20,0.72)"/>
          <circle cx="640" cy="270" r="280" fill="url(#spotBlue)"/>

          <!-- Stainless Canopy Exhaust Hood (Left) -->
          <g filter="url(#dropShadow)">
            <polygon points="105,320 385,320 340,225 150,225" fill="url(#steelLight)" stroke="#CBD5E1" stroke-width="2"/>
            <rect x="105" y="320" width="280" height="24" rx="3" fill="url(#steelHoriz)" stroke="#E2E8F0"/>
            <!-- Baffle Grease Filters -->
            <rect x="158" y="265" width="174" height="45" fill="#1E293B" stroke="#94A3B8"/>
            <path d="M175 268 V308 M195 268 V308 M215 268 V308 M235 268 V308 M255 268 V308 M275 268 V308 M295 268 V308 M315 268 V308" stroke="#64748B" stroke-width="3"/>
            <!-- Ductwork Transition + Fire Damper + Access Hatch -->
            <rect x="210" y="135" width="72" height="90" fill="url(#steelHoriz)" stroke="#94A3B8" stroke-width="1.5"/>
            <rect x="210" y="135" width="490" height="68" rx="4" fill="url(#steelLight)" stroke="#94A3B8" stroke-width="2"/>
            <!-- Flanged Joints -->
            <rect x="355" y="128" width="12" height="82" fill="#475569" stroke="#CBD5E1"/>
            <rect x="520" y="128" width="12" height="82" fill="#475569" stroke="#CBD5E1"/>
            <!-- Backward-Curved Centrifugal Fan Scroll (Right) -->
            <rect x="665" y="355" width="380" height="26" rx="4" fill="url(#steelDark)" stroke="#475569"/>
            <!-- Vibration Isolators -->
            <rect x="695" y="381" width="26" height="32" fill="#F59E0B"/><rect x="985" y="381" width="26" height="32" fill="#F59E0B"/>
            <circle cx="810" cy="240" r="118" fill="url(#steelLight)" stroke="#CBD5E1" stroke-width="2.5"/>
            <circle cx="810" cy="240" r="68" fill="#0F172A" stroke="#38BDF8" stroke-width="3"/>
            <!-- Impeller Blades -->
            <path d="M810 182 Q845 208 864 240 M864 240 Q842 275 810 298 M810 298 Q774 274 752 240 M752 240 Q775 204 810 182" fill="none" stroke="#94A3B8" stroke-width="5"/>
            <circle cx="810" cy="240" r="18" fill="url(#steelHoriz)"/>
            <!-- Fan Discharge Stack -->
            <rect x="855" y="72" width="76" height="108" fill="url(#steelHoriz)" stroke="#CBD5E1" stroke-width="2"/>
            <!-- Drive Motor -->
            <rect x="945" y="255" width="95" height="98" rx="8" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="2"/>
          </g>

          <!-- Laminar Airflow Streamlines -->
          <g fill="none" stroke="#38BDF8" stroke-width="2.5" stroke-linecap="round">
            <path d="M160 418 C175 375 215 350 232 250 C240 190 255 170 330 170 H720" stroke-dasharray="10 7"/>
            <path d="M245 430 C245 385 245 355 248 250 C252 178 270 156 340 156 H710" stroke-dasharray="10 7" opacity="0.8"/>
            <path d="M330 418 C312 375 278 350 264 250 C260 195 280 184 345 184 H720" stroke-dasharray="10 7" opacity="0.65"/>
            <path d="M893 155 V45" stroke="#10B981" stroke-width="3" stroke-dasharray="8 5"/>
          </g>

          <!-- Fire Damper & Inspection Hatch (above streamlines for crisp legibility) -->
          <rect x="398" y="146" width="98" height="46" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="2"/>
          <text x="411" y="173" fill="#FCD34D" font-size="11.5" font-weight="700">DAMPER CF</text>

          <!-- Static Pressure & Flow Callout Badge -->
          <g transform="translate(880, 420)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="265" height="96" rx="10" fill="rgba(7,16,36,0.9)" stroke="#38BDF8" stroke-width="1.5"/>
            <text x="18" y="28" fill="#7DD3FC" font-size="11.5" font-weight="700">MEDIÇÃO DE DESEMPENHO</text>
            <text x="18" y="54" fill="#F8FAFC" font-size="17" font-weight="700">8.500 m³/h • 14,2 m/s</text>
            <text x="18" y="78" fill="#6EE7B7" font-size="12" font-weight="600">ΔP Estática: 420 Pa • NBR 14518 OK</text>
          </g>
        `,
      }),
    },
    {
      slug: "parque-de-diversao-e-playgrounds",
      html: wrapSceneHtml({
        badge: "ABNT NBR 16071 • NBR 15926",
        title: "Segurança em Playgrounds e Parques",
        subtitle: "Laudos Mecânicos, Zonas de Queda (HIC) e Planos de Manutenção",
        accentColor: "#F59E0B",
        svgBody: `
          <!-- EPDM Safety Flooring Plane -->
          <polygon points="80,455 1120,455 1170,565 30,565" fill="#132852" stroke="rgba(56,189,248,0.28)" stroke-width="1.5"/>
          <!-- Circular Safety Fall-Zone Clearance Rings (HIC / ZLQ) -->
          <ellipse cx="460" cy="485" rx="345" ry="44" fill="rgba(16,185,129,0.08)" stroke="#10B981" stroke-width="2" stroke-dasharray="8 5"/>
          <ellipse cx="460" cy="485" rx="220" ry="26" fill="none" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="4 4"/>

          <!-- Multi-Tower Playground Structure -->
          <g filter="url(#dropShadow)">
            <!-- Tower 1 Posts -->
            <rect x="235" y="130" width="14" height="340" rx="4" fill="url(#blueSteel)" stroke="#60A5FA"/>
            <rect x="365" y="130" width="14" height="340" rx="4" fill="url(#blueSteel)" stroke="#60A5FA"/>
            <!-- Tower 2 Posts -->
            <rect x="520" y="160" width="14" height="310" rx="4" fill="url(#blueSteel)" stroke="#60A5FA"/>
            <rect x="640" y="160" width="14" height="310" rx="4" fill="url(#blueSteel)" stroke="#60A5FA"/>
            <!-- Roof & Deck Platforms -->
            <polygon points="220,132 307,75 395,132" fill="url(#amberGrad)" stroke="#FDE68A" stroke-width="1.5"/>
            <rect x="230" y="290" width="154" height="16" rx="4" fill="url(#steelLight)"/>
            <rect x="515" y="305" width="144" height="16" rx="4" fill="url(#steelLight)"/>
            <!-- Suspension Bridge -->
            <path d="M380 296 Q450 326 520 310" fill="none" stroke="#F59E0B" stroke-width="8"/>
            <path d="M380 246 Q450 268 520 255" fill="none" stroke="#94A3B8" stroke-width="3"/>
            <!-- Curved Slide Chute -->
            <path d="M235 298 C165 305 150 400 105 462 L138 468 C178 415 190 332 238 324 Z" fill="url(#amberGrad)" stroke="#FDE68A" stroke-width="1.5"/>
            <!-- Swing A-Frame -->
            <line x1="825" y1="210" x2="780" y2="472" stroke="url(#blueSteel)" stroke-width="11" stroke-linecap="round"/>
            <line x1="825" y1="210" x2="868" y2="472" stroke="url(#blueSteel)" stroke-width="11" stroke-linecap="round"/>
            <line x1="720" y1="215" x2="720" y2="395" stroke="#CBD5E1" stroke-width="3" stroke-dasharray="4 2"/>
            <line x1="762" y1="215" x2="762" y2="395" stroke="#CBD5E1" stroke-width="3" stroke-dasharray="4 2"/>
            <rect x="649" y="205" width="181" height="10" rx="5" fill="url(#steelLight)"/>
            <rect x="712" y="395" width="58" height="10" rx="4" fill="#F59E0B"/>
          </g>

          <!-- Green Anchor Bolt Checkmarks -->
          <g>
            <circle cx="242" cy="470" r="12" fill="#10B981"/><path d="M236 470 L240 474 L249 465" fill="none" stroke="#071024" stroke-width="2.5"/>
            <circle cx="527" cy="470" r="12" fill="#10B981"/><path d="M521 470 L525 474 L534 465" fill="none" stroke="#071024" stroke-width="2.5"/>
            <circle cx="780" cy="472" r="12" fill="#10B981"/><path d="M774 472 L778 476 L787 467" fill="none" stroke="#071024" stroke-width="2.5"/>
          </g>

          <!-- Vernier Caliper Inspection Inset (Right) -->
          <g transform="translate(880, 96)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="275" height="270" rx="14" fill="rgba(7,16,36,0.9)" stroke="#F59E0B" stroke-width="1.8"/>
            <text x="20" y="30" fill="#FCD34D" font-size="11.5" font-weight="700">ENSAIO DE APRISIONAMENTO</text>
            <!-- Caliper graphic -->
            <rect x="30" y="95" width="215" height="18" rx="2" fill="url(#steelLight)"/>
            <path d="M50 113 L50 185 L72 155 L72 113 Z" fill="url(#steelHoriz)"/>
            <path d="M138 113 L138 185 L116 155 L116 113 Z" fill="url(#steelHoriz)"/>
            <rect x="116" y="88" width="52" height="32" rx="3" fill="#0F172A" stroke="#38BDF8"/>
            <text x="123" y="109" fill="#7DD3FC" font-size="11" font-weight="700">68 mm</text>
            <text x="20" y="218" fill="#6EE7B7" font-size="12.5" font-weight="700">VÃO SEGURO (&lt; 89 mm)</text>
            <text x="20" y="242" fill="#CBD5E1" font-size="11.5">PISO EPDM • HIC VERIFICADO</text>
          </g>
        `,
      }),
    },
    {
      slug: "movimentacao-de-materiais-nr-11",
      html: wrapSceneHtml({
        badge: "NR-11 • ABNT NBR 8400 • NBR ISO 4309",
        title: "Movimentação e Içamento de Cargas (NR-11)",
        subtitle: "Ponte Rolante, Empilhadeira, Cabos de Aço e Laudo de Integridade",
        accentColor: "#F59E0B",
        svgBody: `
          <!-- Warehouse Floor Safety Lanes -->
          <polygon points="70,480 1130,480 1185,575 15,575" fill="rgba(15,23,42,0.7)"/>
          <line x1="85" y1="510" x2="1115" y2="510" stroke="#F59E0B" stroke-width="4" stroke-dasharray="28 14"/>

          <!-- Runway Steel Columns & Overhead Double-Girder Bridge Crane -->
          <g filter="url(#dropShadow)">
            <rect x="95" y="110" width="28" height="370" fill="url(#steelDark)" stroke="#64748B"/>
            <rect x="1075" y="110" width="28" height="370" fill="url(#steelDark)" stroke="#64748B"/>
            <rect x="85" y="128" width="1030" height="38" rx="4" fill="url(#amberGrad)" stroke="#FDE68A" stroke-width="1.5"/>
            <rect x="85" y="170" width="1030" height="14" fill="#1E293B"/>
            <!-- Hoist Trolley -->
            <rect x="405" y="96" width="150" height="58" rx="8" fill="url(#steelDark)" stroke="#94A3B8" stroke-width="2"/>
            <rect x="435" y="108" width="52" height="34" rx="4" fill="url(#blueSteel)"/>
            <!-- Wire Ropes & Sheave Block -->
            <line x1="452" y1="154" x2="452" y2="282" stroke="#CBD5E1" stroke-width="3.5"/>
            <line x1="508" y1="154" x2="508" y2="282" stroke="#CBD5E1" stroke-width="3.5"/>
            <rect x="442" y="274" width="76" height="42" rx="6" fill="url(#amberGrad)" stroke="#1E293B" stroke-width="2"/>
            <!-- Forged Hook with Safety Latch -->
            <path d="M480 316 V336 C498 336 502 362 480 364 C466 365 462 352 468 346" fill="none" stroke="url(#steelLight)" stroke-width="8" stroke-linecap="round"/>
            <!-- Rigging Slings & Strapped Steel Pallet -->
            <line x1="480" y1="364" x2="385" y2="412" stroke="#38BDF8" stroke-width="3"/>
            <line x1="480" y1="364" x2="575" y2="412" stroke="#38BDF8" stroke-width="3"/>
            <rect x="372" y="412" width="216" height="56" rx="4" fill="url(#steelHoriz)" stroke="#94A3B8" stroke-width="1.5"/>
            <rect x="366" y="468" width="228" height="12" fill="#B45309"/>
          </g>

          <!-- Counterbalanced Forklift (Right) -->
          <g transform="translate(730, 315)" filter="url(#dropShadow)">
            <rect x="110" y="75" width="138" height="72" rx="14" fill="url(#amberGrad)" stroke="#FDE68A"/>
            <path d="M128 75 L145 12 H212 L228 75" fill="none" stroke="#334155" stroke-width="6"/>
            <rect x="86" y="-12" width="16" height="162" fill="url(#steelDark)" stroke="#94A3B8"/>
            <path d="M16 146 H92 V136 H22" fill="none" stroke="url(#steelLight)" stroke-width="8" stroke-linejoin="round"/>
            <circle cx="135" cy="148" r="24" fill="#0F172A" stroke="#94A3B8" stroke-width="5"/>
            <circle cx="222" cy="148" r="20" fill="#0F172A" stroke="#94A3B8" stroke-width="5"/>
          </g>

          <!-- Engineering SWL & Wire Rope Strand Inset -->
          <g transform="translate(880, 195)">
            <rect x="0" y="0" width="235" height="96" rx="10" fill="rgba(7,16,36,0.88)" stroke="#F59E0B" stroke-width="1.5"/>
            <text x="16" y="28" fill="#FCD34D" font-size="12" font-weight="700">SWL • CAP. MÁX. 10 t</text>
            <text x="16" y="52" fill="#E2E8F0" font-size="12">CABO DE AÇO 6x36 WS</text>
            <text x="16" y="74" fill="#6EE7B7" font-size="11.5" font-weight="700">ENSAIOS &amp; FREIOS • NBR ISO 4309</text>
          </g>
        `,
      }),
    },
    {
      slug: "seguranca-de-maquinas-nr-12",
      html: buildNr12Html(heroDataUri),
    },
    {
      slug: "caldeiras-e-vasos-de-pressao-nr-13",
      html: wrapSceneHtml({
        badge: "NR-13 • ASME BPVC • PROFISSIONAL HABILITADO",
        title: "Caldeiras e Vasos de Pressão (NR-13)",
        subtitle: "Inspeção Periódica, Medição Ultrassônica, Prontuário e PMTA",
        accentColor: "#F59E0B",
        svgBody: `
          <ellipse cx="470" cy="492" rx="380" ry="26" fill="rgba(2,6,20,0.74)"/>
          <circle cx="320" cy="315" r="220" fill="url(#spotAmber)"/>

          <!-- Horizontal Fire-Tube Steam Boiler (Left) -->
          <g filter="url(#dropShadow)">
            <rect x="135" y="425" width="44" height="46" fill="url(#steelDark)"/><rect x="440" y="425" width="44" height="46" fill="url(#steelDark)"/>
            <rect x="115" y="235" width="405" height="190" rx="58" fill="url(#steelLight)" stroke="#CBD5E1" stroke-width="2"/>
            <!-- Firebox Burner & Amber Sight Port -->
            <rect x="85" y="275" width="65" height="110" rx="10" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="2"/>
            <circle cx="152" cy="330" r="22" fill="#0F172A" stroke="#F59E0B" stroke-width="3"/>
            <circle cx="152" cy="330" r="13" fill="#F59E0B" filter="url(#softGlow)"/>
            <!-- Chimney Stack & Steam Header -->
            <rect x="425" y="102" width="56" height="136" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <rect x="260" y="162" width="42" height="74" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <path d="M281 162 V132 H690" fill="none" stroke="url(#steelLight)" stroke-width="18" stroke-linejoin="round"/>
            <!-- Twin Spring-Loaded PSV Safety Relief Valves -->
            <rect x="198" y="196" width="24" height="39" fill="url(#brassGrad)"/>
            <rect x="190" y="176" width="40" height="22" rx="4" fill="#F59E0B" stroke="#FEF08A"/>
            <path d="M196 183 H224 M196 190 H224" stroke="#78350F" stroke-width="2.5"/>
            <rect x="204" y="162" width="12" height="14" fill="url(#brassGrad)"/>
            <rect x="340" y="196" width="24" height="39" fill="url(#brassGrad)"/>
            <rect x="332" y="176" width="40" height="22" rx="4" fill="#F59E0B" stroke="#FEF08A"/>
            <path d="M338 183 H366 M338 190 H366" stroke="#78350F" stroke-width="2.5"/>
            <rect x="346" y="162" width="12" height="14" fill="url(#brassGrad)"/>
            <!-- Sight Glass Water Level Column -->
            <rect x="242" y="275" width="16" height="92" rx="4" fill="#0F172A" stroke="#38BDF8" stroke-width="2"/>
            <rect x="246" y="318" width="8" height="45" fill="#38BDF8"/>
          </g>

          <!-- Vertical ASME Air Receiver Pressure Vessel (Center-Right) -->
          <g filter="url(#dropShadow)">
            <rect x="615" y="425" width="22" height="48" fill="url(#steelDark)"/><rect x="742" y="425" width="22" height="48" fill="url(#steelDark)"/>
            <rect x="605" y="190" width="170" height="240" rx="75" fill="url(#steelHoriz)" stroke="#CBD5E1" stroke-width="2"/>
            <!-- Bolted Manhole Cover -->
            <ellipse cx="690" cy="315" rx="34" ry="44" fill="url(#steelDark)" stroke="#94A3B8" stroke-width="3"/>
            <!-- NR-13 Identification Plate -->
            <rect x="646" y="232" width="88" height="32" rx="3" fill="#071024" stroke="#F59E0B" stroke-width="1.5"/>
            <text x="656" y="252" fill="#FCD34D" font-size="11" font-weight="700">NR-13 • CAT. II</text>
          </g>

          <!-- Foreground Pressure Gauge + Ultrasonic Thickness Probe -->
          <g transform="translate(865, 118)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="275" height="340" rx="14" fill="rgba(7,16,36,0.9)" stroke="#475569" stroke-width="2"/>
            <circle cx="137" cy="112" r="78" fill="#0F172A" stroke="url(#brassGrad)" stroke-width="8"/>
            <circle cx="137" cy="112" r="62" fill="none" stroke="#94A3B8" stroke-dasharray="3 6"/>
            <path d="M84 138 A60 60 0 0 1 178 70" fill="none" stroke="#10B981" stroke-width="6"/>
            <path d="M178 70 A60 60 0 0 1 194 138" fill="none" stroke="#EF4444" stroke-width="6"/>
            <line x1="137" y1="112" x2="174" y2="74" stroke="#F59E0B" stroke-width="4" stroke-linecap="round"/>
            <circle cx="137" cy="112" r="7" fill="#E2E8F0"/>
            <text x="68" y="216" fill="#FCD34D" font-size="13" font-weight="700">PMTA: 10,5 kgf/cm²</text>
            <!-- Ultrasonic Probe Box -->
            <rect x="22" y="238" width="231" height="80" rx="8" fill="#0D1B3E" stroke="#38BDF8" stroke-width="1.5"/>
            <text x="36" y="264" fill="#7DD3FC" font-size="11" font-weight="700">ENSAIO ULTRASSOM (END)</text>
            <text x="36" y="294" fill="#6EE7B7" font-size="20" font-weight="700">8,4 mm</text>
            <text x="120" y="294" fill="#CBD5E1" font-size="12">ESPESSURA OK</text>
          </g>
        `,
      }),
    },
    {
      slug: "andaimes-e-linha-de-vida",
      html: wrapSceneHtml({
        badge: "NR-35 • NR-18 • ABNT NBR 16325",
        title: "Andaimes e Linhas de Vida Estruturais",
        subtitle: "Cálculo Estrutural, Pontos de Ancoragem (15 kN) e Inspeções",
        accentColor: "#F59E0B",
        svgBody: `
          <!-- Concrete Rooftop Parapet & Steel I-Beam Support -->
          <g filter="url(#dropShadow)">
            <rect x="90" y="340" width="660" height="130" fill="url(#steelDark)" stroke="#475569" stroke-width="2"/>
            <rect x="90" y="330" width="660" height="16" fill="url(#steelLight)"/>
            <!-- Stainless Steel Energy-Absorbing Anchor Posts (NBR 16325) -->
            <rect x="175" y="198" width="18" height="134" rx="3" fill="url(#steelLight)" stroke="#E2E8F0"/>
            <rect x="160" y="320" width="48" height="12" fill="#94A3B8"/>
            <rect x="425" y="198" width="18" height="134" rx="3" fill="url(#steelLight)" stroke="#E2E8F0"/>
            <rect x="410" y="320" width="48" height="12" fill="#94A3B8"/>
            <rect x="665" y="198" width="18" height="134" rx="3" fill="url(#steelLight)" stroke="#E2E8F0"/>
            <rect x="650" y="320" width="48" height="12" fill="#94A3B8"/>
            <!-- Turnbuckle + Shock Absorber + 8mm Stainless Lifeline Cable -->
            <rect x="205" y="204" width="38" height="12" rx="4" fill="url(#amberGrad)"/>
            <rect x="615" y="204" width="38" height="12" rx="4" fill="#38BDF8"/>
            <line x1="184" y1="210" x2="674" y2="210" stroke="#E2E8F0" stroke-width="4"/>
            <!-- Fall-arrest load vector arrow (15 kN) -->
            <line x1="434" y1="212" x2="434" y2="275" stroke="#F59E0B" stroke-width="3.5"/>
            <polygon points="434,284 426,268 442,268" fill="#F59E0B"/>
            <rect x="356" y="152" width="156" height="30" rx="5" fill="rgba(7,16,36,0.9)" stroke="#F59E0B"/>
            <text x="369" y="172" fill="#FCD34D" font-size="11.5" font-weight="700">CARGA: 15 kN • TIPO C</text>
          </g>

          <!-- Modular Tubular Scaffolding Along Facade (Right) -->
          <g transform="translate(780, 95)" filter="url(#dropShadow)">
            <!-- Vertical Standards (rects so metallic gradient applies properly) -->
            <rect x="36" y="20" width="10" height="355" rx="2" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <rect x="186" y="20" width="10" height="355" rx="2" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <rect x="326" y="20" width="10" height="355" rx="2" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <!-- Ledgers & Toe-boards -->
            <line x1="40" y1="120" x2="330" y2="120" stroke="#F59E0B" stroke-width="6"/>
            <line x1="40" y1="165" x2="330" y2="165" stroke="#F59E0B" stroke-width="5"/>
            <rect x="40" y="210" width="290" height="14" fill="url(#steelHoriz)"/>
            <rect x="40" y="340" width="290" height="14" fill="url(#steelHoriz)"/>
            <!-- Diagonal Cross-Bracing -->
            <line x1="44" y1="120" x2="188" y2="210" stroke="#38BDF8" stroke-width="4"/>
            <line x1="188" y1="120" x2="44" y2="210" stroke="#38BDF8" stroke-width="4"/>
            <line x1="194" y1="224" x2="328" y2="340" stroke="#38BDF8" stroke-width="4"/>
            <line x1="328" y1="224" x2="194" y2="340" stroke="#38BDF8" stroke-width="4"/>
          </g>

          <!-- ZLQ Clearance Dimension Line -->
          <g stroke="#38BDF8" stroke-width="1.8">
            <line x1="56" y1="210" x2="56" y2="470"/>
            <line x1="46" y1="210" x2="66" y2="210"/><line x1="46" y1="470" x2="66" y2="470"/>
          </g>
          <rect x="66" y="242" width="102" height="44" rx="5" fill="rgba(7,16,36,0.88)" stroke="rgba(56,189,248,0.4)"/>
          <text x="74" y="260" fill="#7DD3FC" font-size="10.5" font-weight="700">ZLQ VERIFICADA</text>
          <text x="74" y="277" fill="#6EE7B7" font-size="10.5" font-weight="700">INOX Ø 8 mm</text>
        `,
      }),
    },
    {
      slug: "estruturas-metalicas",
      html: wrapSceneHtml({
        badge: "ABNT NBR 8800 • NBR 6123 • NBR 14762",
        title: "Estruturas Metálicas e Inspeção Estrutural",
        subtitle: "Projetos de Galpões, Mezaninos, Ligações e Laudos Periódicos",
        accentColor: "#38BDF8",
        svgBody: `
          <ellipse cx="600" cy="492" rx="450" ry="26" fill="rgba(2,6,20,0.75)"/>
          <circle cx="600" cy="240" r="280" fill="url(#spotBlue)"/>

          <!-- Concrete Pedestal Baseplates & Anchor Bolts -->
          <g filter="url(#dropShadow)">
            <rect x="155" y="445" width="90" height="45" rx="3" fill="#334155" stroke="#64748B"/>
            <rect x="168" y="435" width="64" height="10" fill="url(#steelLight)"/>
            <rect x="955" y="445" width="90" height="45" rx="3" fill="#334155" stroke="#64748B"/>
            <rect x="968" y="435" width="64" height="10" fill="url(#steelLight)"/>

            <!-- Wide-Flange I-Beam Columns -->
            <rect x="184" y="185" width="32" height="250" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <rect x="984" y="185" width="32" height="250" fill="url(#steelHoriz)" stroke="#94A3B8"/>

            <!-- Pratt/Warren Steel Roof Truss -->
            <polygon points="184,185 600,92 1016,185 1016,215 184,215" fill="none" stroke="url(#steelLight)" stroke-width="10" stroke-linejoin="round"/>
            <!-- Truss Web Members -->
            <g stroke="#94A3B8" stroke-width="6">
              <line x1="300" y1="162" x2="300" y2="215"/><line x1="300" y1="215" x2="400" y2="140"/>
              <line x1="400" y1="140" x2="400" y2="215"/><line x1="400" y1="215" x2="500" y2="116"/>
              <line x1="500" y1="116" x2="500" y2="215"/><line x1="500" y1="215" x2="600" y2="92"/>
              <line x1="600" y1="92" x2="600" y2="215"/>
              <line x1="700" y1="116" x2="700" y2="215"/><line x1="600" y1="92" x2="700" y2="215"/>
              <line x1="800" y1="140" x2="800" y2="215"/><line x1="700" y1="116" x2="800" y2="215"/>
              <line x1="900" y1="162" x2="900" y2="215"/><line x1="800" y1="140" x2="900" y2="215"/>
            </g>

            <!-- Mezzanine Beam Level -->
            <rect x="216" y="325" width="768" height="22" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="1.5"/>
            <rect x="584" y="347" width="32" height="118" fill="url(#steelHoriz)" stroke="#94A3B8"/>

            <!-- Bolted Gusset Plate Detail Inset (Right) -->
            <g transform="translate(780, 248)">
              <rect x="0" y="0" width="290" height="165" rx="10" fill="rgba(7,16,36,0.9)" stroke="#38BDF8" stroke-width="1.5"/>
              <text x="16" y="26" fill="#7DD3FC" font-size="11" font-weight="700">DETALHE: CHAPA DE NÓ PARAFUSADA</text>
              <polygon points="50,120 120,55 170,120" fill="url(#steelLight)" stroke="#E2E8F0"/>
              <circle cx="95" cy="95" r="5" fill="#0F172A"/><circle cx="115" cy="80" r="5" fill="#0F172A"/>
              <circle cx="135" cy="95" r="5" fill="#0F172A"/><circle cx="115" cy="108" r="5" fill="#0F172A"/>
              <text x="182" y="86" fill="#FCD34D" font-size="11.5" font-weight="700">ASTM A325</text>
              <text x="182" y="108" fill="#6EE7B7" font-size="11.5" font-weight="700">PERFIL W310</text>
              <text x="16" y="146" fill="#CBD5E1" font-size="11">ESFORÇO AXIAL &amp; FLECHA VERIFICADOS</text>
            </g>
          </g>

          <!-- Cyan Axial/Bending Force Diagram Overlay on Truss -->
          <path d="M184 215 Q600 260 1016 215" fill="rgba(56,189,248,0.12)" stroke="#38BDF8" stroke-width="2" stroke-dasharray="6 4"/>
        `,
      }),
    },
    {
      slug: "elevadores-e-escadas-rolantes",
      html: wrapSceneHtml({
        badge: "ABNT NBR 16858 • NBR 16083 • NBR 9050",
        title: "Elevadores e Escadas Rolantes",
        subtitle: "Auditoria Independente, Laudos Técnicos e Modernização",
        accentColor: "#38BDF8",
        svgBody: `
          <ellipse cx="600" cy="498" rx="450" ry="26" fill="rgba(2,6,20,0.74)"/>

          <!-- Left: Traction Elevator Shaft & Machine Room -->
          <g transform="translate(105, 86)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="380" height="405" rx="12" fill="rgba(15,23,42,0.88)" stroke="#334155" stroke-width="2"/>
            <!-- Guide Rails -->
            <line x1="65" y1="90" x2="65" y2="385" stroke="#64748B" stroke-width="6"/>
            <line x1="315" y1="90" x2="315" y2="385" stroke="#64748B" stroke-width="6"/>
            <!-- Traction Machine & Grooved Sheave (Top) -->
            <rect x="110" y="22" width="160" height="62" rx="8" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="1.5"/>
            <circle cx="160" cy="53" r="24" fill="url(#steelLight)" stroke="#E2E8F0" stroke-width="2"/>
            <rect x="200" y="34" width="52" height="38" rx="4" fill="#0F172A" stroke="#F59E0B"/>
            <!-- Steel Hoist Ropes -->
            <line x1="146" y1="74" x2="146" y2="188" stroke="#CBD5E1" stroke-width="2.5"/>
            <line x1="158" y1="74" x2="158" y2="188" stroke="#CBD5E1" stroke-width="2.5"/>
            <line x1="170" y1="74" x2="170" y2="188" stroke="#CBD5E1" stroke-width="2.5"/>
            <!-- Panoramic Glass Cab -->
            <rect x="92" y="188" width="150" height="175" rx="8" fill="rgba(56,189,248,0.16)" stroke="#7DD3FC" stroke-width="2.5"/>
            <rect x="92" y="188" width="150" height="18" fill="url(#steelLight)"/>
            <rect x="92" y="345" width="150" height="18" fill="url(#steelLight)"/>
            <line x1="167" y1="206" x2="167" y2="345" stroke="rgba(186,230,253,0.45)" stroke-width="2"/>
            <!-- Counterweight -->
            <rect x="262" y="155" width="42" height="96" rx="4" fill="url(#steelDark)" stroke="#94A3B8"/>
          </g>

          <!-- Right: 30° Inclined Commercial Escalator Truss -->
          <g transform="translate(530, 110)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="565" height="380" rx="12" fill="rgba(15,23,42,0.88)" stroke="#334155" stroke-width="2"/>
            <!-- Escalator Truss & Handrail -->
            <polygon points="45,320 490,92 520,145 75,373" fill="url(#steelDark)" stroke="#64748B" stroke-width="2"/>
            <path d="M40,260 L485,32" fill="none" stroke="#38BDF8" stroke-width="10" stroke-linecap="round"/>
            <path d="M52,290 L495,62" fill="none" stroke="rgba(186,230,253,0.45)" stroke-width="14"/>
            <!-- Grooved Aluminum Steps -->
            <g fill="url(#steelLight)" stroke="#1E293B">
              <polygon points="105,295 148,295 148,274 105,274"/>
              <polygon points="148,274 191,274 191,253 148,253"/>
              <polygon points="191,253 234,253 234,232 191,232"/>
              <polygon points="234,232 277,232 277,211 234,211"/>
              <polygon points="277,211 320,211 320,190 277,190"/>
              <polygon points="320,190 363,190 363,169 320,169"/>
              <polygon points="363,169 406,169 406,148 363,148"/>
              <polygon points="406,148 449,148 449,127 406,127"/>
            </g>
            <!-- Telemetry Overlay -->
            <rect x="26" y="24" width="248" height="72" rx="8" fill="#071024" stroke="#38BDF8" stroke-width="1.5"/>
            <text x="42" y="50" fill="#7DD3FC" font-size="11.5" font-weight="700">TELEMETRIA TRANSPORTE VERTICAL</text>
            <text x="42" y="76" fill="#F8FAFC" font-size="14" font-weight="700">1,75 m/s • 1.000 kg • FREIO OK</text>
          </g>
        `,
      }),
    },
    {
      slug: "combate-a-incendio",
      html: wrapSceneHtml({
        badge: "COSCIP-RJ • CBMERJ • AVCB / PT / PTS / PET",
        title: "Combate a Incêndio e Casa de Bombas",
        subtitle: "ABNT NBR 13714 • NBR 10897 • Hidrantes, Sprinklers e Laudos",
        accentColor: "#DC2626",
        svgBody: `
          <ellipse cx="560" cy="495" rx="460" ry="26" fill="rgba(2,6,20,0.75)"/>

          <!-- Fire Pump Skid Baseplate -->
          <g filter="url(#dropShadow)">
            <rect x="95" y="445" width="760" height="32" rx="4" fill="url(#steelDark)" stroke="#475569" stroke-width="2"/>
            <!-- Suction & Discharge Red Piping Headers -->
            <rect x="115" y="180" width="720" height="28" rx="6" fill="url(#redFireGrad)" stroke="#FCA5A5" stroke-width="1.5"/>
            <!-- Main Electric Booster Pump (Left) -->
            <rect x="145" y="330" width="165" height="115" rx="12" fill="url(#redFireGrad)" stroke="#FCA5A5" stroke-width="2"/>
            <path d="M162 346 H275 M162 362 H275 M162 378 H275 M162 394 H275 M162 410 H275 M162 426 H275" stroke="rgba(254,202,202,0.3)" stroke-width="3"/>
            <circle cx="330" cy="385" r="46" fill="url(#redFireGrad)" stroke="#FCA5A5" stroke-width="2"/>
            <circle cx="330" cy="385" r="18" fill="#0F172A" stroke="#FCA5A5" stroke-width="2"/>
            <rect x="315" y="208" width="30" height="132" fill="url(#redFireGrad)" stroke="#F87171"/>
            <rect x="307" y="295" width="46" height="10" fill="url(#steelLight)"/>
            <!-- Diesel Backup Pump (Center) -->
            <rect x="425" y="318" width="180" height="127" rx="12" fill="url(#redFireGrad)" stroke="#FCA5A5" stroke-width="2"/>
            <rect x="445" y="285" width="105" height="36" rx="6" fill="url(#steelLight)"/>
            <rect x="448" y="352" width="66" height="44" rx="4" fill="#0F172A" stroke="#FCA5A5"/>
            <rect x="515" y="208" width="30" height="112" fill="url(#redFireGrad)" stroke="#F87171"/>
            <rect x="507" y="295" width="46" height="10" fill="url(#steelLight)"/>
            <!-- Vertical Jockey Pump (Right of Skid) -->
            <rect x="665" y="265" width="70" height="180" rx="10" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="2"/>
            <rect x="658" y="335" width="84" height="12" fill="url(#steelLight)"/>
            <rect x="688" y="208" width="24" height="57" fill="url(#redFireGrad)"/>
            <!-- OS&Y Gate Valves & Brass Check Valves -->
            <circle cx="330" cy="252" r="22" fill="none" stroke="#F59E0B" stroke-width="5"/>
            <line x1="308" y1="252" x2="352" y2="252" stroke="#F59E0B" stroke-width="3"/>
            <circle cx="530" cy="252" r="22" fill="none" stroke="#F59E0B" stroke-width="5"/>
            <line x1="508" y1="252" x2="552" y2="252" stroke="#F59E0B" stroke-width="3"/>
            <!-- Bourdon Pressure Gauges on Header -->
            <circle cx="330" cy="146" r="22" fill="#071024" stroke="#E2E8F0" stroke-width="3"/>
            <line x1="330" y1="146" x2="342" y2="134" stroke="#10B981" stroke-width="2.5"/>
            <circle cx="530" cy="146" r="22" fill="#071024" stroke="#E2E8F0" stroke-width="3"/>
            <line x1="530" y1="146" x2="544" y2="136" stroke="#10B981" stroke-width="2.5"/>
            <rect x="372" y="128" width="118" height="28" rx="4" fill="rgba(7,16,36,0.9)" stroke="#FCA5A5"/>
            <text x="385" y="146" fill="#FCA5A5" font-size="12" font-weight="700">PRESSÃO: 8,0 bar</text>
          </g>

          <!-- Industrial Hydrant Cabinet (Right) -->
          <g transform="translate(895, 130)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="215" height="345" rx="10" fill="url(#redFireGrad)" stroke="#FCA5A5" stroke-width="2.5"/>
            <rect x="20" y="24" width="175" height="225" rx="6" fill="#0F172A" stroke="#FCA5A5" stroke-width="2"/>
            <!-- Coiled Fire Hose + Brass Nozzle -->
            <circle cx="107" cy="130" r="56" fill="none" stroke="#E2E8F0" stroke-width="14"/>
            <circle cx="107" cy="130" r="36" fill="none" stroke="#CBD5E1" stroke-width="10"/>
            <polygon points="102,190 112,190 118,225 96,225" fill="url(#brassGrad)"/>
            <rect x="30" y="268" width="155" height="48" rx="6" fill="rgba(7,16,36,0.85)" stroke="#F59E0B"/>
            <text x="48" y="290" fill="#FCD34D" font-size="12" font-weight="700">HIDRANTE CBMERJ</text>
            <text x="58" y="306" fill="#E2E8F0" font-size="11">VAZÃO ENSAIO OK</text>
          </g>
        `,
      }),
    },
    {
      slug: "perito-e-assistente-tecnico-judicial",
      html: wrapSceneHtml({
        badge: "CPC ARTS. 464–480 • LAUDO DE VEÍCULOS E MÁQUINAS",
        title: "Perito e Assistente Técnico Judicial",
        subtitle: "Quesitos Técnicos, Vistoria Pericial e Pareceres Fundamentados",
        accentColor: "#38BDF8",
        svgBody: `
          <ellipse cx="600" cy="495" rx="465" ry="26" fill="rgba(2,6,20,0.75)"/>
          <circle cx="480" cy="295" r="260" fill="url(#spotBlue)"/>

          <!-- Precision Workbench Surface -->
          <polygon points="70,415 1130,415 1170,515 30,515" fill="url(#steelDark)" stroke="#475569" stroke-width="2"/>

          <!-- Sectioned Helical Gear & Fractured Shaft Specimen -->
          <g filter="url(#dropShadow)">
            <circle cx="315" cy="330" r="95" fill="url(#steelLight)" stroke="#CBD5E1" stroke-width="3"/>
            <circle cx="315" cy="330" r="48" fill="#0F172A" stroke="#94A3B8" stroke-width="3"/>
            <!-- Gear teeth notches -->
            <path d="M315 222 V242 M315 418 V438 M207 330 H227 M403 330 H423 M238 253 L253 268 M377 392 L392 407 M392 253 L377 268 M253 392 L238 407" stroke="#CBD5E1" stroke-width="14"/>
            <!-- Fractured Shaft Extension -->
            <rect x="330" y="302" width="165" height="56" fill="url(#steelHoriz)" stroke="#94A3B8"/>
            <!-- Magnifying Failure-Mode Loupe -->
            <circle cx="485" cy="312" r="56" fill="rgba(56,189,248,0.14)" stroke="#F59E0B" stroke-width="4"/>
            <path d="M465 292 L488 310 L472 328 L502 342" fill="none" stroke="#EF4444" stroke-width="3"/>
            <rect x="420" y="218" width="162" height="28" rx="4" fill="rgba(7,16,36,0.9)" stroke="#F59E0B"/>
            <text x="430" y="236" fill="#FCD34D" font-size="11.5" font-weight="700">NEXO CAUSAL • FADIGA</text>
          </g>

          <!-- Precision Outside Micrometer (0,01 mm) -->
          <g transform="translate(135, 92)" filter="url(#dropShadow)">
            <path d="M40,95 C40,25 140,25 140,95 L118,95 C118,52 62,52 62,95 Z" fill="url(#blueSteel)" stroke="#60A5FA" stroke-width="2"/>
            <rect x="132" y="74" width="136" height="32" rx="5" fill="#071024" stroke="#38BDF8" stroke-width="1.8"/>
            <rect x="26" y="79" width="22" height="22" fill="url(#steelHoriz)"/>
            <text x="150" y="95" fill="#7DD3FC" font-size="13" font-weight="700">0,01 mm</text>
          </g>

          <!-- Engineering Technical Dossier & Scales of Justice Emblem (Right) -->
          <g transform="translate(650, 92)" filter="url(#dropShadow)">
            <rect x="0" y="0" width="465" height="360" rx="14" fill="rgba(15,23,42,0.92)" stroke="#38BDF8" stroke-width="2"/>
            <rect x="24" y="24" width="417" height="44" rx="8" fill="#071024" stroke="rgba(56,189,248,0.3)"/>
            <text x="40" y="51" fill="#7DD3FC" font-size="13" font-weight="700">PARECER TÉCNICO JUDICIAL • CPC ART. 464</text>
            <!-- Stylized Scales of Justice -->
            <g transform="translate(360, 118)" stroke="#F59E0B" stroke-width="2.5" fill="none">
              <line x1="0" y1="-26" x2="0" y2="38"/>
              <line x1="-38" y1="-16" x2="38" y2="-16"/>
              <path d="M-38 -16 L-52 16 H-24 Z"/><path d="M38 -16 L24 16 H52 Z"/>
              <line x1="-22" y1="38" x2="22" y2="38"/>
            </g>
            <!-- Cross-section technical lines -->
            <rect x="24" y="88" width="256" height="142" rx="8" fill="#071024" stroke="#334155"/>
            <line x1="44" y1="120" x2="255" y2="120" stroke="#475569" stroke-width="4"/>
            <line x1="44" y1="146" x2="225" y2="146" stroke="#475569" stroke-width="4"/>
            <line x1="44" y1="172" x2="245" y2="172" stroke="#38BDF8" stroke-width="4"/>
            <line x1="44" y1="198" x2="195" y2="198" stroke="#10B981" stroke-width="4"/>
            <!-- Bottom seal -->
            <rect x="24" y="250" width="417" height="84" rx="8" fill="#071024" stroke="rgba(16,185,129,0.4)"/>
            <text x="42" y="280" fill="#6EE7B7" font-size="13" font-weight="700">LAUDO VEICULAR • QUESITOS • ASSISTÊNCIA TÉCNICA</text>
            <text x="42" y="308" fill="#CBD5E1" font-size="12">RESP. TÉCNICO: ENG. MARCIO MENEZES • CREA-RJ 1990105174</text>
          </g>
        `,
      }),
    },
  ];
}

async function main() {
  const logoPath = path.join(ASSETS_DIR, "logo.png");
  const heroPath = path.join(ASSETS_DIR, "hero.png");

  if (!fs.existsSync(logoPath) || !fs.existsSync(heroPath)) {
    throw new Error("Missing reference assets/logo.png or assets/hero.png");
  }

  const logoDataUri = readBase64Png(logoPath);
  const heroDataUri = readBase64Png(heroPath);

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "msm-assets-chrome-"));
  let cdp;

  try {
    cdp = await launchChromeCdp(userDataDir);

    await cdp.renderHtmlToPng({
      html: favicon32Html(logoDataUri),
      width: 32,
      height: 32,
      outPath: path.join(ASSETS_DIR, "favicon-32.png"),
      omitBackground: true,
      defaultBgRgba: { r: 0, g: 0, b: 0, a: 0 },
    });

    await cdp.renderHtmlToPng({
      html: appleTouchIconHtml(logoDataUri),
      width: 180,
      height: 180,
      outPath: path.join(ASSETS_DIR, "apple-touch-icon.png"),
      omitBackground: false,
      defaultBgRgba: { r: 8, g: 18, b: 40, a: 1 },
    });

    const scenes = getServiceSceneConfigs(heroDataUri);
    for (const scene of scenes) {
      await cdp.renderHtmlToPng({
        html: scene.html,
        width: 1200,
        height: 675,
        outPath: path.join(SERVICES_ASSETS_DIR, `${scene.slug}.png`),
        omitBackground: false,
        defaultBgRgba: { r: 7, g: 16, b: 36, a: 1 },
      });
    }

    console.log(`Generated 2 favicons + ${scenes.length} service PNGs cleanly.`);
  } finally {
    if (cdp) {
      await cdp.close();
    }
    fs.rmSync(userDataDir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
