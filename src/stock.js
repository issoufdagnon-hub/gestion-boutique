// stock.js : seuil d'alerte de stock faible.
// Chaque produit peut avoir son propre seuil (seuilAlerte) : alerte quand il en reste ce nombre ou moins.
// Sans seuil choisi, on garde l'ancienne règle : alerte sous 5.
export const SEUIL_PAR_DEFAUT = 5;

export function aUnSeuil(p) {
  return typeof p?.seuilAlerte === 'number' && Number.isFinite(p.seuilAlerte) && p.seuilAlerte >= 0;
}

export function estStockBas(p) {
  const stock = p?.stock || 0;
  return aUnSeuil(p) ? stock <= p.seuilAlerte : stock < SEUIL_PAR_DEFAUT;
}
