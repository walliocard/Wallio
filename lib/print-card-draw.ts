// Canvas maître : 1500 × 1057 px (A5 paysage — 210 × 148 mm à ~180 DPI)
// Toutes les coordonnées sont exprimées pour ce canvas.
// À l'export : scale = finalWidth / 1500

export const PRINT_W = 1500;
export const PRINT_H = 1057; // A5 paysage

// QR seul : A5 paysage également
export const QR_W = 1500;
export const QR_H = 1057;

// ── Textes traduits ──────────────────────────────────────────────────────────

type CardLang = "fr" | "ro" | "es";

const TEXTS: Record<CardLang, {
  title1: string; title2: string;
  subtitle: string;
  nfc_verb: string; nfc_desc1: string; nfc_desc2: string;
  qr_verb: string; qr_pre: string; qr_grad: string;
  qr_desc1: string; qr_desc2: string; qr_desc3: string;
  add_wallet: string; ou: string;
  // variante inscription
  qr_verb_ins: string; qr_pre_ins: string; qr_grad_ins: string;
  qr_desc1_ins: string; qr_desc2_ins: string; qr_desc3_ins: string;
}> = {
  fr: {
    title1: "Votre fidélité. ", title2: "Simplifiée.",
    subtitle: "Ajoutez notre carte à votre portefeuille en quelques secondes.",
    nfc_verb: "TAPEZ ", nfc_desc1: "Approchez votre", nfc_desc2: "téléphone ici",
    qr_verb: "SCANNEZ", qr_pre: "LE ", qr_grad: "CODE",
    qr_desc1: "Ouvrez l'appareil photo", qr_desc2: "de votre téléphone et", qr_desc3: "ajoutez la carte",
    add_wallet: "Ajoutez à votre portefeuille", ou: "OU",
    qr_verb_ins: "CRÉEZ", qr_pre_ins: "VOTRE ", qr_grad_ins: "COMPTE",
    qr_desc1_ins: "Scannez pour vous inscrire", qr_desc2_ins: "et recevoir votre carte", qr_desc3_ins: "",
  },
  ro: {
    title1: "Fidelitatea ta. ", title2: "Simplificată.",
    subtitle: "Adaugă cardul tău la portofel în câteva secunde.",
    nfc_verb: "ATINGE ", nfc_desc1: "Apropie telefonul", nfc_desc2: "de tag",
    qr_verb: "SCANEAZĂ", qr_pre: "", qr_grad: "CODUL",
    qr_desc1: "Deschide camera", qr_desc2: "telefonului și", qr_desc3: "adaugă cardul",
    add_wallet: "Adaugă la portofel", ou: "SAU",
    qr_verb_ins: "CREEAZĂ", qr_pre_ins: "CONTUL ", qr_grad_ins: "TĂU",
    qr_desc1_ins: "Scanează pentru a te înregistra", qr_desc2_ins: "și a primi cardul tău", qr_desc3_ins: "",
  },
  es: {
    title1: "Tu fidelidad. ", title2: "Simplificada.",
    subtitle: "Añade tu tarjeta al monedero en segundos.",
    nfc_verb: "ACERCA ", nfc_desc1: "Acerca tu teléfono", nfc_desc2: "al tag NFC",
    qr_verb: "ESCANEA", qr_pre: "EL ", qr_grad: "CÓDIGO",
    qr_desc1: "Abre la cámara", qr_desc2: "de tu teléfono y", qr_desc3: "añade la tarjeta",
    add_wallet: "Añadir al monedero", ou: "O",
    qr_verb_ins: "CREA", qr_pre_ins: "TU ", qr_grad_ins: "CUENTA",
    qr_desc1_ins: "Escanea para registrarte", qr_desc2_ins: "y recibir tu tarjeta", qr_desc3_ins: "",
  },
};

// ── Utilitaires ──────────────────────────────────────────────────────────────

async function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Recolore une image monochrome (ex: icône NFC) à la couleur du thème via source-in.
// En thème par défaut, color = #4472F5 (= couleur d'origine du SVG) → aucun changement visuel.
function tintImage(img: HTMLImageElement, color: string, size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const cx = c.getContext("2d")!;
  cx.drawImage(img, 0, 0, size, size);
  cx.globalCompositeOperation = "source-in";
  cx.fillStyle = color;
  cx.fillRect(0, 0, size, size);
  return c;
}

async function loadQRImage(url: string, size: number): Promise<HTMLImageElement | null> {
  try {
    const QRCode = (await import("qrcode")).default;
    const dataUrl = await QRCode.toDataURL(url, {
      width: size, margin: 4,
      color: { dark: "#000000", light: "#FFFFFF" },
      errorCorrectionLevel: "H",
    });
    return new Promise(resolve => {
      const img = new Image();
      img.onload  = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  } catch { return null; }
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y,     x + w, y + r,     r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x,     y + h, x,     y + h - r, r);
  ctx.lineTo(x,     y + r);
  ctx.arcTo(x,     y,     x + r, y,         r);
  ctx.closePath();
}

function drawBadgeCentered(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number, y: number, w: number, h: number,
  p: (v: number) => number,
) {
  if (!img) return;
  const natR = img.naturalWidth / (img.naturalHeight || 1);
  const boxW = p(w), boxH = p(h);
  const boxR = boxW / boxH;
  let dw: number, dh: number;
  if (natR > boxR) { dw = boxW; dh = boxW / natR; }
  else             { dh = boxH; dw = boxH * natR; }
  ctx.drawImage(img, cx - dw / 2, y + (boxH - dh) / 2, dw, dh);
}

// ── Personnalisation marchand (couleur + logo) ───────────────────────────────

export type PrintOpts = { couleur?: string | null; logoUrl?: string; nom?: string };

function hexToRgbStr(hex: string): string {
  const h = hex.replace("#", "");
  return `${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)}`;
}

// Thème : couleur marchand valide → tout en cette couleur ; sinon → lavande d'origine.
// Aucune palette recalculée : les vagues réutilisent les MÊMES opacités faibles.
function theme(couleur?: string | null) {
  const use = !!couleur && /^#[0-9a-f]{6}$/i.test(couleur);
  const rgb = use ? hexToRgbStr(couleur as string) : "";
  return {
    use,
    blue:   use ? (couleur as string) : "#4472F5",
    indigo: use ? (couleur as string) : "#6A5AF9",
    violet: use ? (couleur as string) : "#8A5CF6",
    // vagues : 3 couches (opacités d'origine conservées)
    waves: use
      ? [{ dy: 0, opa: 0.10, c: rgb }, { dy: 30, opa: 0.08, c: rgb }, { dy: -20, opa: 0.06, c: rgb }]
      : [{ dy: 0, opa: 0.10, c: "100,140,255" }, { dy: 30, opa: 0.08, c: "130,110,250" }, { dy: -20, opa: 0.06, c: "165,110,245" }],
    borderRgba: use ? `rgba(${rgb},0.45)` : "rgba(68,114,245,0.45)",
  };
}

// Chargement logo avec CORS (requis pour toDataURL). Échec → null → fallback initiale.
async function loadLogo(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Tuile logo (ou initiale) à gauche du titre. Logo non carré : contain, jamais déformé.
function drawLogoTile(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, size: number,
  img: HTMLImageElement | null, nom: string | undefined, accent: string,
  p: (v: number) => number,
) {
  rr(ctx, x, y, size, size, size * 0.24);
  ctx.save(); ctx.clip();
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(x, y, size, size);
  if (img && img.naturalWidth > 0) {
    const r = img.naturalWidth / img.naturalHeight;
    let dw = size, dh = size;
    if (r > 1) dh = size / r; else dw = size * r;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = accent;
    ctx.font = `600 ${p(52)}px -apple-system, 'Helvetica Neue', Arial, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText((nom?.[0] || "W").toUpperCase(), x + size / 2, y + size / 2 + p(2));
  }
  ctx.restore();
  rr(ctx, x, y, size, size, size * 0.24);
  ctx.strokeStyle = "rgba(0,0,0,0.08)"; ctx.lineWidth = p(1.5); ctx.stroke();
}

// ── NFC + QR (A5 paysage) ────────────────────────────────────────────────────

export async function drawPrintCard(
  canvas: HTMLCanvasElement,
  qrUrl: string,
  scale = 1,
  lang: CardLang = "fr",
  inscription = false,
  opts: PrintOpts = {},
) {
  const W = PRINT_W * scale;
  const H = PRINT_H * scale;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const p = (v: number) => v * scale;

  const T    = TEXTS[lang] ?? TEXTS.fr;
  const font  = `-apple-system, 'Helvetica Neue', Arial, sans-serif`;
  const th = theme(opts.couleur);
  const blue  = th.blue;
  const indigo = th.indigo;
  const violet = th.violet;
  const logoImg = await loadLogo(opts.logoUrl);

  // 1. Background
  ctx.fillStyle = "#F0F0F5";
  ctx.fillRect(0, 0, W, H);

  // 2. Card (A5 paysage — 50px margins all sides)
  const CARD_H = PRINT_H - 100; // 957
  ctx.shadowColor = "rgba(0,0,0,0.10)";
  ctx.shadowBlur = p(40); ctx.shadowOffsetY = p(8);
  rr(ctx, p(50), p(50), p(1400), p(CARD_H), p(55));
  ctx.fillStyle = "#F8F8FA"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  ctx.save();
  rr(ctx, p(50), p(50), p(1400), p(CARD_H), p(55));
  ctx.clip();

  // Vagues (fond bas de carte)
  const CARD_BOTTOM = 50 + CARD_H; // 1007
  const waves = th.waves;
  waves.forEach(({ dy, opa, c }) => {
    const y0 = p(700 + dy);
    ctx.beginPath();
    ctx.moveTo(p(50),   y0 + p(60));
    ctx.bezierCurveTo(p(350),  y0 - p(30), p(600),  y0 + p(70), p(750),  y0 + p(20));
    ctx.bezierCurveTo(p(900),  y0 - p(20), p(1150), y0 + p(50), p(1450), y0 + p(30));
    ctx.lineTo(p(1450), p(CARD_BOTTOM));
    ctx.lineTo(p(50),   p(CARD_BOTTOM));
    ctx.closePath();
    ctx.fillStyle = `rgba(${c},${opa})`; ctx.fill();
  });

  // Titre (+ logo marchand à gauche si contexte marchand)
  ctx.font = `600 ${p(64)}px ${font}`;
  ctx.textBaseline = "top"; ctx.textAlign = "left";
  const w1 = ctx.measureText(T.title1).width;
  const w2 = ctx.measureText(T.title2).width;
  const hasBrand = !!(opts.logoUrl || opts.nom);
  const logoSize = p(104), logoGap = p(28);
  const groupW = (w1 + w2) + (hasBrand ? logoSize + logoGap : 0);
  const groupX = p(750) - groupW / 2;
  if (hasBrand) {
    drawLogoTile(ctx, groupX, p(112), logoSize, logoImg, opts.nom, indigo, p);
  }
  const titleStartX = hasBrand ? groupX + logoSize + logoGap : groupX;
  ctx.font = `600 ${p(64)}px ${font}`;
  ctx.textBaseline = "top"; ctx.textAlign = "left";
  ctx.fillStyle = "#15171A";
  ctx.fillText(T.title1, titleStartX, p(120));
  const gTitle = ctx.createLinearGradient(titleStartX + w1, 0, titleStartX + w1 + w2, 0);
  gTitle.addColorStop(0, blue); gTitle.addColorStop(0.5, indigo); gTitle.addColorStop(1, violet);
  ctx.fillStyle = gTitle;
  ctx.fillText(T.title2, titleStartX + w1, p(120));

  // Sous-titre
  ctx.font = `400 ${p(24)}px ${font}`;
  ctx.fillStyle = "#596170"; ctx.textAlign = "center";
  ctx.fillText(T.subtitle, p(750), p(220));

  // Bloc NFC (gauche)
  ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = p(20); ctx.shadowOffsetY = p(4);
  rr(ctx, p(120), p(295), p(570), p(340), p(36));
  ctx.fillStyle = "#FFFFFF"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = th.borderRgba; ctx.lineWidth = p(1.5); ctx.stroke();

  // Cercle NFC (Liquid Glass)
  const ncx = p(290), ncy = p(465);
  ctx.save();
  ctx.beginPath(); ctx.arc(ncx, ncy, p(110), 0, Math.PI * 2); ctx.clip();
  const glassBase = ctx.createRadialGradient(ncx, ncy - p(20), 0, ncx, ncy, p(110));
  glassBase.addColorStop(0,   "rgba(255,255,255,0.92)");
  glassBase.addColorStop(0.5, "rgba(252,252,255,0.78)");
  glassBase.addColorStop(1,   "rgba(245,245,250,0.60)");
  ctx.fillStyle = glassBase; ctx.fillRect(ncx - p(110), ncy - p(110), p(220), p(220));
  const specGrad = ctx.createLinearGradient(ncx - p(110), ncy - p(110), ncx + p(20), ncy + p(10));
  specGrad.addColorStop(0,    "rgba(255,255,255,0.65)");
  specGrad.addColorStop(0.30, "rgba(255,255,255,0.18)");
  specGrad.addColorStop(1,    "rgba(255,255,255,0.00)");
  ctx.fillStyle = specGrad; ctx.fillRect(ncx - p(110), ncy - p(110), p(220), p(220));
  ctx.restore();
  const rimGrad = ctx.createLinearGradient(ncx, ncy - p(110), ncx, ncy + p(110));
  rimGrad.addColorStop(0,   "rgba(255,255,255,0.90)");
  rimGrad.addColorStop(0.5, "rgba(210,215,230,0.30)");
  rimGrad.addColorStop(1,   "rgba(190,200,220,0.15)");
  ctx.beginPath(); ctx.arc(ncx, ncy, p(110), 0, Math.PI * 2);
  ctx.strokeStyle = rimGrad; ctx.lineWidth = p(1.5); ctx.stroke();

  const nfcImg = await loadImg("/nfc-icon.svg");
  if (nfcImg) ctx.drawImage(tintImage(nfcImg, blue, p(136)), p(222), p(398), p(136), p(136));

  // Texte NFC
  ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.font = `600 ${p(30)}px ${font}`;
  const verbW = ctx.measureText(T.nfc_verb).width;
  ctx.fillStyle = "#15171A"; ctx.fillText(T.nfc_verb, p(420), p(405));
  ctx.fillStyle = blue;      ctx.fillText("NFC", p(420) + verbW, p(405));
  ctx.font = `400 ${p(20)}px ${font}`; ctx.fillStyle = "#596170";
  ctx.fillText(T.nfc_desc1, p(420), p(405 + 36 + 18));
  ctx.fillText(T.nfc_desc2, p(420), p(405 + 36 + 18 + 28));

  // Bloc QR (droite)
  ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = p(20); ctx.shadowOffsetY = p(4);
  rr(ctx, p(810), p(295), p(570), p(340), p(36));
  ctx.fillStyle = "#FFFFFF"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = th.borderRgba; ctx.lineWidth = p(1.5); ctx.stroke();

  const qrSize = Math.round(p(260));
  const qrImg  = await loadQRImage(qrUrl, qrSize);
  if (qrImg) {
    ctx.drawImage(qrImg, p(840), p(335), p(260), p(260));
  } else {
    ctx.fillStyle = "#F0F0F0"; rr(ctx, p(840), p(335), p(260), p(260), p(8)); ctx.fill();
  }

  // Texte QR
  const qrVerb = inscription ? T.qr_verb_ins : T.qr_verb;
  const qrPre  = inscription ? T.qr_pre_ins  : T.qr_pre;
  const qrGrad = inscription ? T.qr_grad_ins : T.qr_grad;
  const qrD1   = inscription ? T.qr_desc1_ins : T.qr_desc1;
  const qrD2   = inscription ? T.qr_desc2_ins : T.qr_desc2;
  const qrD3   = inscription ? T.qr_desc3_ins : T.qr_desc3;

  ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.font = `600 ${p(30)}px ${font}`;
  ctx.fillStyle = "#15171A"; ctx.fillText(qrVerb, p(1130), p(375));
  if (qrPre) {
    const preW = ctx.measureText(qrPre).width;
    ctx.fillStyle = "#15171A"; ctx.fillText(qrPre, p(1130), p(375 + 34));
    const gCode = ctx.createLinearGradient(p(1130) + preW, 0, p(1130) + preW + ctx.measureText(qrGrad).width, 0);
    gCode.addColorStop(0, blue); gCode.addColorStop(1, violet);
    ctx.fillStyle = gCode; ctx.fillText(qrGrad, p(1130) + preW, p(375 + 34));
  } else {
    const gCode = ctx.createLinearGradient(p(1130), 0, p(1130) + ctx.measureText(qrGrad).width, 0);
    gCode.addColorStop(0, blue); gCode.addColorStop(1, violet);
    ctx.fillStyle = gCode; ctx.fillText(qrGrad, p(1130), p(375 + 34));
  }
  ctx.font = `400 ${p(17)}px ${font}`; ctx.fillStyle = "#596170";
  const descY = p(375 + 34 + 34 + 18);
  ctx.fillText(qrD1, p(1130), descY);
  ctx.fillText(qrD2, p(1130), descY + p(24));
  ctx.fillText(qrD3, p(1130), descY + p(48));

  // Séparateur "OU"
  ctx.strokeStyle = "rgba(0,0,0,0.10)"; ctx.lineWidth = p(1);
  ctx.beginPath(); ctx.moveTo(p(750), p(330)); ctx.lineTo(p(750), p(430)); ctx.stroke();
  ctx.beginPath(); ctx.arc(p(750), p(465), p(35), 0, Math.PI * 2);
  ctx.fillStyle = "#F8F8FA"; ctx.fill(); ctx.stroke();
  ctx.font = `500 ${p(20)}px ${font}`; ctx.fillStyle = "#8E8E93";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(T.ou, p(750), p(465));
  ctx.beginPath(); ctx.moveTo(p(750), p(500)); ctx.lineTo(p(750), p(630));
  ctx.strokeStyle = "rgba(0,0,0,0.10)"; ctx.lineWidth = p(1); ctx.stroke();

  // "Ajoutez à votre portefeuille"
  ctx.font = `400 ${p(18)}px ${font}`; ctx.fillStyle = "#596170";
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillText(T.add_wallet, p(750), p(680));

  // Badges Wallet
  const appleImg  = await loadImg("/apple-wallet-badge.svg");
  const googleImg = await loadImg("/google-wallet-badge.svg");
  drawBadgeCentered(ctx, appleImg,  p(580), p(820), 300, 78, p);
  drawBadgeCentered(ctx, googleImg, p(920), p(820), 300, 78, p);

  // WALLIO
  ctx.font = `500 ${p(24)}px ${font}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillStyle = indigo;
  ctx.letterSpacing = `${p(8)}px`;
  ctx.fillText("WALLIO", p(750), p(950));
  ctx.letterSpacing = "0px";

  ctx.restore();
}

// ── QR seul (A5 paysage) ────────────────────────────────────────────────────

export async function drawPrintCardQROnly(
  canvas: HTMLCanvasElement,
  qrUrl: string,
  scale = 1,
  lang: CardLang = "fr",
  inscription = false,
  opts: PrintOpts = {},
) {
  const W = QR_W * scale;
  const H = QR_H * scale;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const p = (v: number) => v * scale;

  const T     = TEXTS[lang] ?? TEXTS.fr;
  const font  = `-apple-system, 'Helvetica Neue', Arial, sans-serif`;
  const th = theme(opts.couleur);
  const blue  = th.blue;
  const indigo = th.indigo;
  const violet = th.violet;
  const logoImg = await loadLogo(opts.logoUrl);

  const CARD_H = QR_H - 100; // 957

  // Background
  ctx.fillStyle = "#F0F0F5";
  ctx.fillRect(0, 0, W, H);

  // Card
  ctx.shadowColor = "rgba(0,0,0,0.10)"; ctx.shadowBlur = p(40); ctx.shadowOffsetY = p(8);
  rr(ctx, p(50), p(50), p(1400), p(CARD_H), p(55));
  ctx.fillStyle = "#F8F8FA"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  ctx.save();
  rr(ctx, p(50), p(50), p(1400), p(CARD_H), p(55));
  ctx.clip();

  const CARD_BOTTOM = 50 + CARD_H;

  // Vagues
  const waves = th.waves.map((w, i) => ({ ...w, dy: [0, 35, -25][i] }));
  waves.forEach(({ dy, opa, c }) => {
    const y0 = p(700 + dy);
    ctx.beginPath();
    ctx.moveTo(p(50),   y0 + p(60));
    ctx.bezierCurveTo(p(350), y0 - p(30), p(600), y0 + p(70), p(750), y0 + p(20));
    ctx.bezierCurveTo(p(900), y0 - p(20), p(1150), y0 + p(50), p(1450), y0 + p(30));
    ctx.lineTo(p(1450), p(CARD_BOTTOM)); ctx.lineTo(p(50), p(CARD_BOTTOM)); ctx.closePath();
    ctx.fillStyle = `rgba(${c},${opa})`; ctx.fill();
  });

  // Titre (+ logo marchand à gauche si contexte marchand)
  ctx.font = `600 ${p(62)}px ${font}`;
  ctx.textBaseline = "top"; ctx.textAlign = "left";
  const t1W   = ctx.measureText(T.title1).width;
  const t2W   = ctx.measureText(T.title2).width;
  const hasBrand = !!(opts.logoUrl || opts.nom);
  const logoSize = p(96), logoGap = p(26);
  const grpW = (t1W + t2W) + (hasBrand ? logoSize + logoGap : 0);
  const grpX = p(750) - grpW / 2;
  if (hasBrand) drawLogoTile(ctx, grpX, p(82), logoSize, logoImg, opts.nom, indigo, p);
  const startX = hasBrand ? grpX + logoSize + logoGap : grpX;
  ctx.fillStyle = "#15171A";
  ctx.fillText(T.title1, startX, p(90));
  const gTitle = ctx.createLinearGradient(startX + t1W, 0, startX + t1W + t2W, 0);
  gTitle.addColorStop(0, blue); gTitle.addColorStop(0.5, indigo); gTitle.addColorStop(1, violet);
  ctx.fillStyle = gTitle;
  ctx.fillText(T.title2, startX + t1W, p(90));

  if (inscription) {
    // ── Layout INSCRIPTION : QR centré, texte en dessous ────────────────────

    // Sous-titre
    ctx.font = `400 ${p(22)}px ${font}`; ctx.fillStyle = "#596170";
    ctx.textAlign = "center";
    ctx.fillText("Rejoignez notre programme de fidélité en quelques secondes", p(750), p(185));

    // ── Bloc : séparation pile au centre (x=750) ──────────────────────────────
    // QR zone : centre-gauche  |  Texte zone : centre-droite
    const qrSz   = p(410);   // QR agrandi
    const gap    = p(60);    // espace entre QR et texte (30px de chaque côté du centre)
    const pad    = p(40);    // padding interne bloc
    // QR : se termine à x=750-gap/2=720, commence à 720-410=310, bloc gauche=310-40=270
    const qrRight  = p(750) - gap / 2;    // p(720)
    const qrLeft   = qrRight - qrSz;       // p(310)
    const blkLeft  = qrLeft - pad;         // p(270)
    // Texte : commence à x=750+gap/2=780, bloc droit=780+largeur texte+40
    const tX       = p(750) + gap / 2;     // p(780)
    const blkRight = p(1230);              // symétrique : 1500-270=1230
    const blkW     = blkRight - blkLeft;

    const qrPad = pad;
    const blockH = qrSz + qrPad * 2;
    const blockY = p(255);
    const qrImg  = await loadQRImage(qrUrl, Math.round(qrSz));

    ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = p(20); ctx.shadowOffsetY = p(4);
    rr(ctx, blkLeft, blockY, blkW, blockH, p(36));
    ctx.fillStyle = "#FFFFFF"; ctx.fill();
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = th.borderRgba; ctx.lineWidth = p(1.5); ctx.stroke();

    if (qrImg) ctx.drawImage(qrImg, qrLeft, blockY + qrPad, qrSz, qrSz);

    // Séparateur vertical
    ctx.strokeStyle = "rgba(0,0,0,0.10)"; ctx.lineWidth = p(1);
    ctx.beginPath();
    ctx.moveTo(p(750), blockY + p(40));
    ctx.lineTo(p(750), blockY + blockH - p(40));
    ctx.stroke();

    // Texte à droite — centré horizontalement et verticalement dans la zone droite
    const cX   = (tX + blkRight) / 2;
    const tF   = p(50);
    const dF   = p(27);
    const lGap = p(10);
    const sGap = p(24);
    const tH   = tF + lGap + tF + sGap + dF + lGap + dF;
    const tY   = blockY + (blockH - tH) / 2;

    // Ligne 1 : verbe — centré
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.font = `700 ${tF}px ${font}`; ctx.fillStyle = "#15171A";
    ctx.fillText(T.qr_verb_ins, cX, tY);

    // Ligne 2 : pre + gradient — centrés en tant qu'unité
    const preW2  = T.qr_pre_ins ? ctx.measureText(T.qr_pre_ins).width : 0;
    const gradW2 = ctx.measureText(T.qr_grad_ins).width;
    const line2X = cX - (preW2 + gradW2) / 2;
    const gCode  = ctx.createLinearGradient(line2X + preW2, 0, line2X + preW2 + gradW2, 0);
    gCode.addColorStop(0, blue); gCode.addColorStop(1, violet);
    ctx.textAlign = "left";
    if (T.qr_pre_ins) { ctx.fillStyle = "#15171A"; ctx.fillText(T.qr_pre_ins, line2X, tY + tF + lGap); }
    ctx.fillStyle = gCode; ctx.fillText(T.qr_grad_ins, line2X + preW2, tY + tF + lGap);

    // Description — 2 lignes, centrées
    ctx.font = `400 ${dF}px ${font}`; ctx.fillStyle = "#596170";
    ctx.textAlign = "center";
    const dY2 = tY + tF + lGap + tF + sGap;
    ctx.fillText(T.qr_desc1_ins, cX, dY2);
    ctx.fillText(T.qr_desc2_ins, cX, dY2 + dF + lGap);

    // "Ajoutez à votre portefeuille"
    ctx.font = `400 ${p(18)}px ${font}`; ctx.fillStyle = "#596170";
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(T.add_wallet, p(750), blockY + blockH + p(28));

    // Badges — même espacement que la carte standard
    const appleImg  = await loadImg("/apple-wallet-badge.svg");
    const googleImg = await loadImg("/google-wallet-badge.svg");
    const badgeY = blockY + blockH + p(90);
    drawBadgeCentered(ctx, appleImg,  p(580), badgeY, 300, 78, p);
    drawBadgeCentered(ctx, googleImg, p(920), badgeY, 300, 78, p);

    // WALLIO — ancré en bas de carte
    ctx.font = `500 ${p(22)}px ${font}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = indigo;
    ctx.letterSpacing = `${p(8)}px`;
    ctx.fillText("WALLIO", p(750), p(CARD_BOTTOM) - p(55));
    ctx.letterSpacing = "0px";

  } else {
    // ── Layout STANDARD : QR à gauche, texte à droite ───────────────────────

    // Sous-titre
    ctx.font = `400 ${p(22)}px ${font}`; ctx.fillStyle = "#596170";
    ctx.textAlign = "center";
    ctx.fillText(T.subtitle, p(750), p(185));

    // Bloc QR
    const blockY  = p(270);
    const qrSz    = p(310);
    const qrPad   = p(44);
    const blockH  = qrSz + qrPad * 2;
    const qrImg   = await loadQRImage(qrUrl, Math.round(qrSz));

    ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = p(20); ctx.shadowOffsetY = p(4);
    rr(ctx, p(100), blockY, p(1300), blockH, p(36));
    ctx.fillStyle = "#FFFFFF"; ctx.fill();
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = th.borderRgba; ctx.lineWidth = p(1.5); ctx.stroke();

    if (qrImg) ctx.drawImage(qrImg, p(150), blockY + qrPad, qrSz, qrSz);

    const titleF  = p(56);
    const descF   = p(24);
    const lineGap = p(10);
    const sectGap = p(24);
    const groupH  = titleF + lineGap + titleF + sectGap + descF + lineGap + descF + lineGap + descF;
    const textX   = p(150) + qrSz + p(60);
    const textY   = blockY + (blockH - groupH) / 2;

    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.font = `700 ${titleF}px ${font}`; ctx.fillStyle = "#15171A";
    ctx.fillText(T.qr_verb, textX, textY);
    if (T.qr_pre) {
      const preW = ctx.measureText(T.qr_pre).width;
      ctx.fillStyle = "#15171A"; ctx.fillText(T.qr_pre, textX, textY + titleF + lineGap);
      const gCode = ctx.createLinearGradient(textX + preW, 0, textX + preW + ctx.measureText(T.qr_grad).width, 0);
      gCode.addColorStop(0, blue); gCode.addColorStop(1, violet);
      ctx.fillStyle = gCode; ctx.fillText(T.qr_grad, textX + preW, textY + titleF + lineGap);
    } else {
      const gCode = ctx.createLinearGradient(textX, 0, textX + ctx.measureText(T.qr_grad).width, 0);
      gCode.addColorStop(0, blue); gCode.addColorStop(1, violet);
      ctx.fillStyle = gCode; ctx.fillText(T.qr_grad, textX, textY + titleF + lineGap);
    }
    ctx.font = `400 ${descF}px ${font}`; ctx.fillStyle = "#596170";
    const dY = textY + titleF + lineGap + titleF + sectGap;
    ctx.fillText(T.qr_desc1, textX, dY);
    ctx.fillText(T.qr_desc2, textX, dY + descF + lineGap);
    ctx.fillText(T.qr_desc3, textX, dY + (descF + lineGap) * 2);

    const afterBlock = blockY + blockH + p(44);
    ctx.font = `400 ${p(19)}px ${font}`; ctx.fillStyle = "#596170";
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(T.add_wallet, p(750), afterBlock);

    const appleImg  = await loadImg("/apple-wallet-badge.svg");
    const googleImg = await loadImg("/google-wallet-badge.svg");
    const badgeY = afterBlock + p(52);
    drawBadgeCentered(ctx, appleImg,  p(435),  badgeY, 300, 78, p);
    drawBadgeCentered(ctx, googleImg, p(1065), badgeY, 300, 78, p);

    ctx.font = `500 ${p(22)}px ${font}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = indigo;
    ctx.letterSpacing = `${p(8)}px`;
    ctx.fillText("WALLIO", p(750), badgeY + p(110));
    ctx.letterSpacing = "0px";
  }

  ctx.restore();
}

// ── NFC seul (A5 paysage) ────────────────────────────────────────────────────

export async function drawPrintCardNFCOnly(
  canvas: HTMLCanvasElement,
  scale = 1,
  lang: CardLang = "fr",
  opts: PrintOpts = {},
) {
  const W = PRINT_W * scale;
  const H = PRINT_H * scale;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const p = (v: number) => v * scale;

  const T      = TEXTS[lang] ?? TEXTS.fr;
  const font   = `-apple-system, 'Helvetica Neue', Arial, sans-serif`;
  const th = theme(opts.couleur);
  const blue   = th.blue;
  const indigo = th.indigo;
  const violet = th.violet;
  const logoImg = await loadLogo(opts.logoUrl);

  const CARD_H = PRINT_H - 100;

  ctx.fillStyle = "#F0F0F5";
  ctx.fillRect(0, 0, W, H);

  ctx.shadowColor = "rgba(0,0,0,0.10)"; ctx.shadowBlur = p(40); ctx.shadowOffsetY = p(8);
  rr(ctx, p(50), p(50), p(1400), p(CARD_H), p(55));
  ctx.fillStyle = "#F8F8FA"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  ctx.save();
  rr(ctx, p(50), p(50), p(1400), p(CARD_H), p(55));
  ctx.clip();

  const CARD_BOTTOM = 50 + CARD_H;
  const waves = th.waves.map((w, i) => ({ ...w, dy: [0, 35, -25][i] }));
  waves.forEach(({ dy, opa, c }) => {
    const y0 = p(700 + dy);
    ctx.beginPath();
    ctx.moveTo(p(50),   y0 + p(60));
    ctx.bezierCurveTo(p(350), y0 - p(30), p(600), y0 + p(70), p(750), y0 + p(20));
    ctx.bezierCurveTo(p(900), y0 - p(20), p(1150), y0 + p(50), p(1450), y0 + p(30));
    ctx.lineTo(p(1450), p(CARD_BOTTOM)); ctx.lineTo(p(50), p(CARD_BOTTOM)); ctx.closePath();
    ctx.fillStyle = `rgba(${c},${opa})`; ctx.fill();
  });

  // Titre (+ logo marchand à gauche si contexte marchand)
  ctx.font = `600 ${p(62)}px ${font}`;
  ctx.textBaseline = "top"; ctx.textAlign = "left";
  const t1W   = ctx.measureText(T.title1).width;
  const t2W   = ctx.measureText(T.title2).width;
  const hasBrand = !!(opts.logoUrl || opts.nom);
  const logoSize = p(96), logoGap = p(26);
  const grpW = (t1W + t2W) + (hasBrand ? logoSize + logoGap : 0);
  const grpX = p(750) - grpW / 2;
  if (hasBrand) drawLogoTile(ctx, grpX, p(82), logoSize, logoImg, opts.nom, indigo, p);
  const startX = hasBrand ? grpX + logoSize + logoGap : grpX;
  ctx.fillStyle = "#15171A";
  ctx.fillText(T.title1, startX, p(90));
  const gTitle = ctx.createLinearGradient(startX + t1W, 0, startX + t1W + t2W, 0);
  gTitle.addColorStop(0, blue); gTitle.addColorStop(0.5, indigo); gTitle.addColorStop(1, violet);
  ctx.fillStyle = gTitle;
  ctx.fillText(T.title2, startX + t1W, p(90));

  // Sous-titre
  ctx.font = `400 ${p(22)}px ${font}`; ctx.fillStyle = "#596170";
  ctx.textAlign = "center";
  ctx.fillText(T.subtitle, p(750), p(185));

  // Bloc NFC
  const blockY = p(270);
  const blockH = p(398);
  const ncx    = p(330);
  const ncy    = blockY + blockH / 2;

  ctx.shadowColor = "rgba(0,0,0,0.06)"; ctx.shadowBlur = p(20); ctx.shadowOffsetY = p(4);
  rr(ctx, p(100), blockY, p(1300), blockH, p(36));
  ctx.fillStyle = "#FFFFFF"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = th.borderRgba; ctx.lineWidth = p(1.5); ctx.stroke();

  // Cercle NFC Liquid Glass
  ctx.save();
  ctx.beginPath(); ctx.arc(ncx, ncy, p(130), 0, Math.PI * 2); ctx.clip();
  const glassBase = ctx.createRadialGradient(ncx, ncy - p(20), 0, ncx, ncy, p(130));
  glassBase.addColorStop(0,   "rgba(255,255,255,0.92)");
  glassBase.addColorStop(0.5, "rgba(252,252,255,0.78)");
  glassBase.addColorStop(1,   "rgba(245,245,250,0.60)");
  ctx.fillStyle = glassBase; ctx.fillRect(ncx - p(130), ncy - p(130), p(260), p(260));
  const specGrad = ctx.createLinearGradient(ncx - p(130), ncy - p(130), ncx + p(20), ncy + p(10));
  specGrad.addColorStop(0,    "rgba(255,255,255,0.65)");
  specGrad.addColorStop(0.30, "rgba(255,255,255,0.18)");
  specGrad.addColorStop(1,    "rgba(255,255,255,0.00)");
  ctx.fillStyle = specGrad; ctx.fillRect(ncx - p(130), ncy - p(130), p(260), p(260));
  ctx.restore();
  const rimGrad = ctx.createLinearGradient(ncx, ncy - p(130), ncx, ncy + p(130));
  rimGrad.addColorStop(0,   "rgba(255,255,255,0.90)");
  rimGrad.addColorStop(0.5, "rgba(210,215,230,0.30)");
  rimGrad.addColorStop(1,   "rgba(190,200,220,0.15)");
  ctx.beginPath(); ctx.arc(ncx, ncy, p(130), 0, Math.PI * 2);
  ctx.strokeStyle = rimGrad; ctx.lineWidth = p(1.5); ctx.stroke();

  const nfcImg = await loadImg("/nfc-icon.svg");
  if (nfcImg) ctx.drawImage(tintImage(nfcImg, blue, p(136)), ncx - p(68), ncy - p(68), p(136), p(136));

  // Texte NFC
  const titleF  = p(56);
  const descF   = p(24);
  const lineGap = p(12);
  const sectGap = p(28);
  const groupH  = titleF + sectGap + descF + lineGap + descF;
  const textX   = p(510);
  const textY   = blockY + (blockH - groupH) / 2;

  ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.font = `700 ${titleF}px ${font}`;
  const verbW = ctx.measureText(T.nfc_verb).width;
  ctx.fillStyle = "#15171A"; ctx.fillText(T.nfc_verb, textX, textY);
  const gNfc = ctx.createLinearGradient(textX + verbW, 0, textX + verbW + ctx.measureText("NFC").width, 0);
  gNfc.addColorStop(0, blue); gNfc.addColorStop(1, violet);
  ctx.fillStyle = gNfc; ctx.fillText("NFC", textX + verbW, textY);

  ctx.font = `400 ${descF}px ${font}`; ctx.fillStyle = "#596170";
  ctx.fillText(T.nfc_desc1, textX, textY + titleF + sectGap);
  ctx.fillText(T.nfc_desc2, textX, textY + titleF + sectGap + descF + lineGap);

  // "Ajoutez à votre portefeuille"
  const afterBlock = blockY + blockH + p(44);
  ctx.font = `400 ${p(19)}px ${font}`; ctx.fillStyle = "#596170";
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillText(T.add_wallet, p(750), afterBlock);

  // Badges
  const appleImg2  = await loadImg("/apple-wallet-badge.svg");
  const googleImg2 = await loadImg("/google-wallet-badge.svg");
  const badgeY2 = afterBlock + p(52);
  drawBadgeCentered(ctx, appleImg2,  p(435),  badgeY2, 300, 78, p);
  drawBadgeCentered(ctx, googleImg2, p(1065), badgeY2, 300, 78, p);

  // WALLIO
  ctx.font = `500 ${p(22)}px ${font}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillStyle = indigo;
  ctx.letterSpacing = `${p(8)}px`;
  ctx.fillText("WALLIO", p(750), badgeY2 + p(110));
  ctx.letterSpacing = "0px";

  ctx.restore();
}
