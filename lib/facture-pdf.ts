/* eslint-disable */
// @ts-nocheck
// Facture Wallio en PDF vectoriel (A4), dessinée avec jsPDF.
// Module de rendu uniquement — ne pas modifier le dessin (tailles, couleurs, textes, espacements).
//   const doc = creerFacturePdf(jsPDF, ressources, facture)
//   doc.save(`${facture.numero}.pdf`)
// ressources : { polices: { normal, medium, semibold } en base64 (TTF), cachet?: data URL PNG }
// facture    : voir exemple.json

const ENCRE = '#141826', GRIS = '#5F6780', FILET = '#E3E5EE', FOND = '#F7F7FA', BLANC = '#FFFFFF'
const BLEU = [47, 123, 255], VIOLET = [139, 92, 246]
const L = 210, H = 297, M = 18, D = L - M // largeur, hauteur, marge, bord droit (mm)
const BAS = 272 // limite basse du contenu, au-dessus du pied de page
const NB = ' '

export function formaterMontant(n, devise = 'DH') {
  const centimes = Math.round(n * 100)
  const signe = centimes < 0 ? '-' : ''
  const abs = Math.abs(centimes)
  const entier = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, NB)
  const reste = abs % 100
  return `${signe}${entier}${reste ? ',' + String(reste).padStart(2, '0') : ''}${NB}${devise}`
}

// 'AAAA-MM-JJ' -> '28 décembre 2026', sans passer par le fuseau horaire
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
export function formaterDate(iso) {
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number)
  return `${j === 1 ? '1er' : j}${NB}${MOIS[m - 1]}${NB}${a}`
}

const UNITES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf']
const DIZAINES = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt']
function moinsDeCent(n, final) {
  if (n < 20) return UNITES[n]
  const d = Math.floor(n / 10), u = n % 10
  if (d === 7 || d === 9) return DIZAINES[d] + (d === 7 && u === 1 ? ' et ' : '-') + UNITES[10 + u]
  if (u === 0) return DIZAINES[d] + (d === 8 && final ? 's' : '')
  return DIZAINES[d] + (u === 1 && d !== 8 ? ' et un' : '-' + UNITES[u])
}
function moinsDeMille(n, final) {
  const c = Math.floor(n / 100), r = n % 100
  if (!c) return moinsDeCent(r, final)
  return (c > 1 ? UNITES[c] + ' ' : '') + 'cent' + (c > 1 && !r && final ? 's' : '') + (r ? ' ' + moinsDeCent(r, final) : '')
}
export function enLettres(n) { // entier de 0 à 999 999
  if (n < 1000) return moinsDeMille(n, true)
  const m = Math.floor(n / 1000), r = n % 1000
  return (m > 1 ? moinsDeMille(m, false) + ' ' : '') + 'mille' + (r ? ' ' + moinsDeMille(r, true) : '')
}
export function montantEnLettres(n) {
  const centimes = Math.round(n * 100), e = Math.floor(centimes / 100), c = centimes % 100
  return `${enLettres(e)} dirham${e > 1 ? 's' : ''}${c ? ` et ${enLettres(c)} centime${c > 1 ? 's' : ''}` : ''}`
}

export function creerFacturePdf(jsPDF: any, { polices, cachet }: { polices: any; cachet?: any }, f: any): any {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  for (const [style, b64] of Object.entries(polices)) {
    doc.addFileToVFS(`Geist-${style}.ttf`, b64)
    doc.addFont(`Geist-${style}.ttf`, `Geist-${style}`, 'normal')
  }
  doc.setProperties({ title: `Facture ${f.numero}`, author: 'Wallio', subject: `Facture ${f.numero}` })
  doc.setLanguage('fr')

  const devise = f.devise || 'DH'
  const total = f.lignes.reduce((s, l) => s + Math.round(l.quantite * l.prixUnitaire * 100), 0) / 100

  // ---- outils ----
  const style = (taille, graisse = 'normal', couleur = ENCRE) =>
    doc.setFont(`Geist-${graisse}`, 'normal').setFontSize(taille).setTextColor(couleur)
  const texte = (t, x, y, align = 'left') => doc.text(String(t), x, y, { align })
  const filet = (y, x1 = M, x2 = D) => doc.setDrawColor(FILET).setLineWidth(0.2).line(x1, y, x2, y)
  const couper = (t, largeur) => doc.splitTextToSize(String(t), largeur)

  // Dégradé bleu -> violet, en vrai dégradé vectoriel (API avancée de jsPDF)
  let nDegrade = 0
  const degrade = (x, w, tracer) => doc.advancedAPI(d => {
    const cle = `degrade${nDegrade++}`
    d.addShadingPattern(cle, new d.ShadingPattern('axial', [x, 0, x + w, 0], [{ offset: 0, color: BLEU }, { offset: 1, color: VIOLET }]))
    tracer(d)
    d.fill({ key: cle, matrix: d.Matrix(1, 0, 0, 1, 0, 0) })
  })
  const logo = (x, y, largeur) => {
    const k = largeur / 287, X = v => x + (v - 104) * k, Y = v => y + (v - 127) * k
    const pts = [[104, 127], [152, 127], [188, 277], [226, 127], [270, 127], [308, 278], [345, 127], [391, 127], [333, 347], [285, 347], [247, 197], [211, 347], [162, 347]]
    degrade(x, largeur, d => {
      pts.forEach(([a, b], i) => (i ? d.lineTo(X(a), Y(b)) : d.moveTo(X(a), Y(b))))
      d.close()
    })
  }

  // ---- en-tête ----
  logo(M, 18, 11.5)
  style(17, 'semibold'); texte('wallio', M + 14.5, 25.7)
  style(24, 'semibold'); texte('Facture', D, 25.2, 'right')
  style(10, 'normal', GRIS); texte(`N°${NB}${f.numero}`, D, 31.6, 'right')

  // ---- repères : date, période, statut ----
  let y = 43
  const paye = f.statut === 'payee'
  const reperes = [
    ["Date d'émission", formaterDate(f.dateEmission)],
    ...(f.echeance && !paye ? [['À régler avant le', formaterDate(f.echeance)]] : []),
    ...(f.periode ? [["Période d'abonnement", `${formaterDate(f.periode.debut)} au ${formaterDate(f.periode.fin)}`]] : []),
    ['Statut', paye ? (f.datePaiement ? `Payée le ${formaterDate(f.datePaiement)}` : 'Payée') : 'À régler'],
  ]
  doc.setFillColor(FOND).roundedRect(M, y, D - M, 19, 4, 4, 'F')
  // Colonnes à la largeur de leur contenu, espace restant réparti
  const largeurs = reperes.map(([a, b]) => { style(8.5); const la = doc.getTextWidth(a); style(10, 'medium'); return Math.max(la, doc.getTextWidth(b)) })
  const jeu = (D - M - 14 - largeurs.reduce((a, b) => a + b, 0)) / Math.max(1, reperes.length - 1)
  let x = M + 7
  reperes.forEach(([a, b], i) => {
    style(8.5, 'normal', GRIS); texte(a, x, y + 7.6)
    style(10, 'medium'); texte(b, x, y + 13.2)
    x += largeurs[i] + jeu
  })

  // ---- émetteur et client ----
  y = 75
  const partie = (titre, p, px) => {
    style(8.5, 'normal', GRIS); texte(titre, px, y)
    style(12, 'semibold')
    let py = y + 6.6
    for (const l of couper(p.nom, 76)) { texte(l, px, py); py += 5.2 }
    style(9.5, 'normal', GRIS)
    for (const ligne of [p.qualite, p.adresse, p.ville, p.ice && `ICE ${p.ice}`, p.if && `IF ${p.if}`, p.tp && `TP ${p.tp}`, p.identifiant].filter(Boolean))
      for (const l of couper(ligne, 76)) { texte(l, px, py); py += 4.9 }
    return py
  }
  y = Math.max(partie('Émetteur', f.emetteur, M), partie('Facturé à', f.client, 116)) + 9

  // ---- lignes ----
  const cQte = 134, cPu = 163
  const enteteTableau = () => {
    style(8.5, 'normal', GRIS)
    texte('Description', M, y); texte('Qté', cQte, y, 'right'); texte('Prix unitaire', cPu, y, 'right'); texte('Montant', D, y, 'right')
    filet(y + 3.2); y += 10.4
  }
  const nouvellePage = () => { doc.addPage(); y = 24 }
  enteteTableau()
  for (const l of f.lignes) {
    style(11, 'medium'); const titre = couper(l.titre, 96)
    style(9); const detail = l.detail ? couper(l.detail, 96) : []
    const h = titre.length * 5 + detail.length * 4.4
    if (y + h > BAS) { nouvellePage(); enteteTableau() }
    style(11, 'medium'); titre.forEach((t, i) => texte(t, M, y + i * 5))
    texte(formaterMontant(l.quantite * l.prixUnitaire, devise), D, y, 'right')
    style(10, 'normal', GRIS); texte(l.quantite, cQte, y, 'right'); texte(formaterMontant(l.prixUnitaire, devise), cPu, y, 'right')
    style(9, 'normal', GRIS); detail.forEach((t, i) => texte(t, M, y + titre.length * 5 + 0.2 + i * 4.4))
    y += h + 1.4; filet(y); y += 7.4
  }

  // ---- total ---- (total, paiement et cachet restent toujours ensemble)
  if (y + 84 > BAS) nouvellePage()
  y += 1
  const bx = 116, bw = D - bx, bh = 23
  degrade(bx, bw, d => d.roundedRect(bx, y, bw, bh, 4, 4, null))
  style(9.5, 'medium', BLANC); texte(paye ? 'Total payé' : 'Total à payer', bx + 6.5, y + 8)
  style(21, 'semibold', BLANC); texte(formaterMontant(total, devise), bx + 6.5, y + 17.4)

  style(8.5, 'normal', GRIS); texte('Arrêtée la présente facture à la somme de', M, y + 4)
  style(10, 'medium')
  let ty = y + 9.4
  const lettres = devise === 'DH' ? montantEnLettres(total) : formaterMontant(total, devise)
  for (const l of couper(lettres[0].toUpperCase() + lettres.slice(1), 86)) { texte(l, M, ty); ty += 4.9 }
  style(8.5, 'normal', GRIS)
  for (const l of couper(f.mentionTva, 86)) { texte(l, M, ty + 1.4); ty += 4.2 }

  // ---- paiement et cachet ----
  y += bh + 14
  const p = f.paiement
  style(12, 'semibold'); texte(paye ? 'Paiement reçu' : 'Paiement', M, y)
  style(12, 'semibold'); texte('Cachet et signature', bx, y)
  let py = y + 8
  const reference = p.reference || f.numero
  const infos = paye
    ? [['Mode', p.mode], ['Date', f.datePaiement && formaterDate(f.datePaiement)], ['Référence', reference]]
    : [['Mode', p.mode], ['Banque', p.banque], ['Titulaire', p.titulaire], ['RIB', p.rib], ['SWIFT / BIC', p.swift], ['Motif du virement', reference]]
  for (const [a, b] of infos.filter(([, b]) => b)) {
    style(9, 'normal', GRIS); texte(a, M, py)
    style(9.5, 'medium'); texte(b, M + 32, py)
    py += 6.3
  }
  if (cachet) doc.addImage(cachet, 'PNG', bx, y + 4, 40, 40, 'cachet', 'SLOW')

  // ---- pied de page ----
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); filet(280)
    style(8.5, 'normal', GRIS)
    texte(f.contact.join('   ·   '), M, 286)
    if (pages > 1) texte(`${f.numero}   ·   ${i} / ${pages}`, D, 286, 'right')
  }
  return doc
}
