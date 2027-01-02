// repository.js : opérations de lecture/écriture pour Gestion Boutique.
import { openDatabase } from './database.js';

// === PRODUITS ===

export async function ajouterProduit(produit) {
  const db = await openDatabase();
  const id = crypto.randomUUID();
  const maintenant = new Date().toISOString();
  const p = { id, dateCreation: maintenant, ...produit, stock: produit.stock ?? 0, actif: true };
  await db.add('produits', p);
  return p;
}

export async function modifierProduit(id, modifications) {
  const db = await openDatabase();
  const p = await db.get('produits', id);
  if (!p) throw new Error('Produit introuvable.');
  const maj = { ...p, ...modifications };
  await db.put('produits', maj);
  return maj;
}

export async function lireProduits() {
  const db = await openDatabase();
  return db.getAll('produits');
}

export async function lireProduit(id) {
  const db = await openDatabase();
  return db.get('produits', id);
}

// === CLIENTS ===

export async function ajouterClient(client) {
  const db = await openDatabase();
  const id = crypto.randomUUID();
  const c = { id, dateCreation: new Date().toISOString(), ...client };
  await db.add('clients', c);
  return c;
}

export async function modifierClient(id, modifications) {
  const db = await openDatabase();
  const c = await db.get('clients', id);
  if (!c) throw new Error('Client introuvable.');
  const maj = { ...c, ...modifications };
  await db.put('clients', maj);
  return maj;
}

export async function lireClients() {
  const db = await openDatabase();
  return db.getAll('clients');
}

export async function lireClient(id) {
  const db = await openDatabase();
  return db.get('clients', id);
}

// === VENTES ===

export async function enregistrerVente({ clientId, clientNom, lignes, montantTotal, montantPaye, typePaiement }) {
  const db = await openDatabase();
  const cleIdempotence = crypto.randomUUID();
  const tx = db.transaction(['ventes', 'lignesVente', 'produits', 'paiements', 'operations', 'journal_audit'], 'readwrite');

  // Vérifier l'idempotence
  const existe = await tx.objectStore('operations').get(cleIdempotence);
  if (existe) { await tx.done; return null; }

  const venteId = crypto.randomUUID();
  const maintenant = new Date().toISOString();

  // Créer la vente
  const vente = {
    id: venteId,
    clientId: clientId || null,
    clientNom: clientNom || 'Comptant',
    dateHeure: maintenant,
    montantTotal,
    montantPaye: montantPaye ?? montantTotal,
    typePaiement: typePaiement || 'comptant',
    statut: 'actif',
  };
  await tx.objectStore('ventes').add(vente);

  // Créer les lignes et mettre à jour le stock
  for (const ligne of lignes) {
    const ligneId = crypto.randomUUID();
    await tx.objectStore('lignesVente').add({
      id: ligneId,
      venteId,
      produitId: ligne.produitId,
      nomProduit: ligne.nomProduit,
      quantite: ligne.quantite,
      prixUnitaire: ligne.prixUnitaire,
      prixAchat: ligne.prixAchat || 0,
      sousTotal: ligne.quantite * ligne.prixUnitaire,
      typeVente: ligne.typeVente || 'gros',
      qteParGros: ligne.qteParGros || 1,
    });

    // Diminuer le stock (pour vente au détail, convertir en unité gros)
    const produit = await tx.objectStore('produits').get(ligne.produitId);
    if (produit) {
      let reduction = ligne.quantite;
      if (ligne.typeVente === 'detail' && ligne.qteParGros > 1) {
        reduction = ligne.quantite / ligne.qteParGros;
      }
      produit.stock = Math.max(0, (produit.stock || 0) - reduction);
      produit.stock = Math.round(produit.stock * 100) / 100;
      await tx.objectStore('produits').put(produit);
    }
  }

  // Si paiement partiel ou total, enregistrer le paiement
  if (montantPaye > 0) {
    await tx.objectStore('paiements').add({
      id: crypto.randomUUID(),
      venteId,
      clientId: clientId || null,
      montant: montantPaye,
      dateHeure: maintenant,
      motif: 'Paiement à la vente',
    });
  }

  await tx.objectStore('operations').add({ cleIdempotence });
  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: maintenant, action: 'VENTE',
    entite: 'vente', entiteId: venteId,
    avant: null, apres: { montantTotal, typePaiement, lignes: lignes.length },
    motif: null, operationId: cleIdempotence,
  });

  await tx.done;
  return vente;
}

export async function annulerVente(venteId, motif) {
  const db = await openDatabase();
  const tx = db.transaction(['ventes', 'lignesVente', 'produits', 'journal_audit'], 'readwrite');

  const vente = await tx.objectStore('ventes').get(venteId);
  if (!vente || vente.statut === 'annule') throw new Error('Vente introuvable ou déjà annulée.');

  // Restaurer le stock (pour vente au détail, convertir en unité gros)
  const lignes = await tx.objectStore('lignesVente').index('venteId').getAll(venteId);
  for (const ligne of lignes) {
    const produit = await tx.objectStore('produits').get(ligne.produitId);
    if (produit) {
      let ajout = ligne.quantite;
      if (ligne.typeVente === 'detail' && ligne.qteParGros > 1) {
        ajout = ligne.quantite / ligne.qteParGros;
      }
      produit.stock = (produit.stock || 0) + ajout;
      produit.stock = Math.round(produit.stock * 100) / 100;
      await tx.objectStore('produits').put(produit);
    }
  }

  vente.statut = 'annule';
  vente.motifAnnulation = motif;
  vente.dateAnnulation = new Date().toISOString();
  await tx.objectStore('ventes').put(vente);

  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: new Date().toISOString(), action: 'ANNULATION_VENTE',
    entite: 'vente', entiteId: venteId,
    avant: { statut: 'actif' }, apres: { statut: 'annule', motif },
    motif, operationId: null,
  });

  await tx.done;
}

export async function modifierVente(venteId, lignesModifiees, nouveauMontantPaye) {
  const db = await openDatabase();
  const tx = db.transaction(['ventes', 'lignesVente', 'produits', 'journal_audit'], 'readwrite');

  const vente = await tx.objectStore('ventes').get(venteId);
  if (!vente || vente.statut === 'annule') throw new Error('Vente introuvable ou annulée.');

  const anciennesLignes = await tx.objectStore('lignesVente').index('venteId').getAll(venteId);
  const ancienTotal = vente.montantTotal;

  // Ajuster le stock pour chaque ligne modifiée
  for (const lm of lignesModifiees) {
    const ancienne = anciennesLignes.find(l => l.id === lm.id);
    if (!ancienne) continue;

    const produit = await tx.objectStore('produits').get(ancienne.produitId);
    if (produit) {
      // Restaurer l'ancien stock
      let ancienneReduction = ancienne.quantite;
      if (ancienne.typeVente === 'detail' && ancienne.qteParGros > 1) {
        ancienneReduction = ancienne.quantite / ancienne.qteParGros;
      }
      produit.stock = (produit.stock || 0) + ancienneReduction;

      // Appliquer la nouvelle réduction
      let nouvelleReduction = lm.quantite;
      if (ancienne.typeVente === 'detail' && ancienne.qteParGros > 1) {
        nouvelleReduction = lm.quantite / ancienne.qteParGros;
      }
      produit.stock = Math.max(0, produit.stock - nouvelleReduction);
      produit.stock = Math.round(produit.stock * 100) / 100;
      await tx.objectStore('produits').put(produit);
    }

    // Mettre à jour la ligne
    ancienne.quantite = lm.quantite;
    ancienne.prixUnitaire = lm.prixUnitaire;
    ancienne.sousTotal = lm.quantite * lm.prixUnitaire;
    await tx.objectStore('lignesVente').put(ancienne);
  }

  // Recalculer le total
  const toutesLignes = await tx.objectStore('lignesVente').index('venteId').getAll(venteId);
  const nouveauTotal = toutesLignes.reduce((s, l) => s + l.sousTotal, 0);

  vente.montantTotal = nouveauTotal;
  vente.montantPaye = Math.min(nouveauMontantPaye ?? vente.montantPaye, nouveauTotal);
  vente.typePaiement = vente.montantPaye >= nouveauTotal ? 'comptant' : 'credit';
  await tx.objectStore('ventes').put(vente);

  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: new Date().toISOString(), action: 'MODIFICATION_VENTE',
    entite: 'vente', entiteId: venteId,
    avant: { montantTotal: ancienTotal },
    apres: { montantTotal: nouveauTotal, lignesModifiees: lignesModifiees.length },
    motif: 'Modification de vente', operationId: null,
  });

  await tx.done;
  return { ...vente, montantTotal: nouveauTotal };
}

export async function lireVentes() {
  const db = await openDatabase();
  return db.getAll('ventes');
}

export async function lireLignesVente(venteId) {
  const db = await openDatabase();
  return db.getAllFromIndex('lignesVente', 'venteId', venteId);
}

// === APPROVISIONNEMENTS ===

export async function ajouterApprovisionnement({ produitId, nomProduit, quantite, prixAchatUnit, prixAchat, fournisseur }) {
  // Accepte aussi l'ancien nom « prixAchat » pour ne jamais perdre le prix tapé.
  prixAchatUnit = Number(prixAchatUnit ?? prixAchat) || 0;
  const db = await openDatabase();
  const tx = db.transaction(['approvisionnements', 'produits', 'journal_audit'], 'readwrite');
  const id = crypto.randomUUID();
  const maintenant = new Date().toISOString();

  const appro = {
    id, produitId, nomProduit, quantite, prixAchatUnit,
    coutTotal: quantite * prixAchatUnit,
    fournisseur: fournisseur || '',
    dateHeure: maintenant,
  };
  await tx.objectStore('approvisionnements').add(appro);

  // Augmenter le stock et mettre à jour le prix d'achat
  const produit = await tx.objectStore('produits').get(produitId);
  if (produit) {
    produit.stock = (produit.stock || 0) + quantite;
    if (prixAchatUnit > 0) produit.prixAchat = prixAchatUnit;
    await tx.objectStore('produits').put(produit);
  }

  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: maintenant, action: 'APPROVISIONNEMENT',
    entite: 'approvisionnement', entiteId: id,
    avant: null, apres: { produitId, quantite, prixAchatUnit },
    motif: null, operationId: null,
  });

  await tx.done;
  return appro;
}

export async function modifierApprovisionnement(approId, { quantite, prixAchatUnit, fournisseur }) {
  const db = await openDatabase();
  const tx = db.transaction(['approvisionnements', 'produits', 'journal_audit'], 'readwrite');

  const appro = await tx.objectStore('approvisionnements').get(approId);
  if (!appro) throw new Error('Approvisionnement introuvable.');

  const produit = await tx.objectStore('produits').get(appro.produitId);
  if (produit) {
    // Ajuster le stock : retirer l'ancienne quantité, ajouter la nouvelle
    produit.stock = Math.max(0, (produit.stock || 0) - appro.quantite + quantite);
    produit.stock = Math.round(produit.stock * 100) / 100;
    if (prixAchatUnit > 0) produit.prixAchat = prixAchatUnit;
    await tx.objectStore('produits').put(produit);
  }

  const avant = { quantite: appro.quantite, prixAchatUnit: appro.prixAchatUnit, coutTotal: appro.coutTotal };
  appro.quantite = quantite;
  appro.prixAchatUnit = prixAchatUnit;
  appro.coutTotal = quantite * prixAchatUnit;
  appro.fournisseur = fournisseur || appro.fournisseur;
  await tx.objectStore('approvisionnements').put(appro);

  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: new Date().toISOString(), action: 'MODIFICATION_APPRO',
    entite: 'approvisionnement', entiteId: approId,
    avant, apres: { quantite, prixAchatUnit, coutTotal: appro.coutTotal },
    motif: 'Modification approvisionnement', operationId: null,
  });

  await tx.done;
  return appro;
}

export async function supprimerApprovisionnement(approId) {
  const db = await openDatabase();
  const tx = db.transaction(['approvisionnements', 'produits', 'journal_audit'], 'readwrite');

  const appro = await tx.objectStore('approvisionnements').get(approId);
  if (!appro) throw new Error('Approvisionnement introuvable.');

  // Retirer la quantité du stock
  const produit = await tx.objectStore('produits').get(appro.produitId);
  if (produit) {
    produit.stock = Math.max(0, (produit.stock || 0) - appro.quantite);
    produit.stock = Math.round(produit.stock * 100) / 100;
    await tx.objectStore('produits').put(produit);
  }

  await tx.objectStore('approvisionnements').delete(approId);

  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: new Date().toISOString(), action: 'SUPPRESSION_APPRO',
    entite: 'approvisionnement', entiteId: approId,
    avant: { quantite: appro.quantite, produitId: appro.produitId }, apres: null,
    motif: 'Suppression approvisionnement', operationId: null,
  });

  await tx.done;
}

export async function lireApprovisionnements() {
  const db = await openDatabase();
  return db.getAll('approvisionnements');
}

// Corriger le montant payé d'une vente (en cas d'erreur d'enregistrement)
export async function corrigerPaiementVente(venteId, nouveauMontantPaye, motif) {
  const db = await openDatabase();
  const tx = db.transaction(['ventes', 'journal_audit'], 'readwrite');

  const vente = await tx.objectStore('ventes').get(venteId);
  if (!vente) throw new Error('Vente introuvable.');

  const ancien = vente.montantPaye;
  vente.montantPaye = nouveauMontantPaye;
  vente.typePaiement = nouveauMontantPaye >= vente.montantTotal ? 'comptant' : 'credit';
  await tx.objectStore('ventes').put(vente);

  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: new Date().toISOString(), action: 'CORRECTION_PAIEMENT',
    entite: 'vente', entiteId: venteId,
    avant: { montantPaye: ancien }, apres: { montantPaye: nouveauMontantPaye },
    motif: motif || 'Correction de paiement', operationId: null,
  });

  await tx.done;
}

// === PAIEMENTS ===

export async function enregistrerPaiement({ venteId, clientId, montant, motif }) {
  const db = await openDatabase();
  const tx = db.transaction(['paiements', 'ventes', 'journal_audit'], 'readwrite');
  const id = crypto.randomUUID();
  const maintenant = new Date().toISOString();

  await tx.objectStore('paiements').add({
    id, venteId, clientId, montant, dateHeure: maintenant, motif: motif || 'Paiement',
  });

  // Mettre à jour le montant payé sur la vente
  const vente = await tx.objectStore('ventes').get(venteId);
  if (vente) {
    vente.montantPaye = (vente.montantPaye || 0) + montant;
    if (vente.montantPaye >= vente.montantTotal) {
      vente.typePaiement = 'comptant';
    }
    await tx.objectStore('ventes').put(vente);
  }

  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: maintenant, action: 'PAIEMENT',
    entite: 'paiement', entiteId: id,
    avant: null, apres: { venteId, montant },
    motif, operationId: null,
  });

  await tx.done;
}

export async function lirePaiements() {
  const db = await openDatabase();
  return db.getAll('paiements');
}

export async function lirePaiementsClient(clientId) {
  const db = await openDatabase();
  return db.getAllFromIndex('paiements', 'clientId', clientId);
}

// === JOURNAL ===

export async function lireJournal() {
  const db = await openDatabase();
  return db.getAll('journal_audit');
}

// === UTILITAIRES ===

export async function demanderStockagePersistant() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {}
}

export async function compterEnregistrements() {
  const db = await openDatabase();
  const [produits, ventes, clients] = await Promise.all([
    db.count('produits'),
    db.count('ventes'),
    db.count('clients'),
  ]);
  return { produits, ventes, clients };
}

// === INVENTAIRE ===
// Le comptage en cours est gardé dans 'parametres' (clé inventaireEnCours),
// pour pouvoir compter en plusieurs fois sans rien perdre.
// Pour chaque produit compté on garde le stock de l'appli AU MOMENT du comptage :
// si des ventes ont lieu entre le comptage et la validation, elles restent prises en compte.

const CLE_INVENTAIRE = 'inventaireEnCours';
const arrondi2 = (n) => Math.round(n * 100) / 100;

export async function lireInventaireEnCours() {
  const db = await openDatabase();
  return (await db.get('parametres', CLE_INVENTAIRE)) || null;
}

export async function commencerInventaire() {
  const db = await openDatabase();
  const existant = await db.get('parametres', CLE_INVENTAIRE);
  if (existant) return existant;
  const brouillon = { cle: CLE_INVENTAIRE, debut: new Date().toISOString(), comptes: {} };
  await db.put('parametres', brouillon);
  return brouillon;
}

// quantite = null pour effacer le comptage d'un produit.
export async function noterComptage(produitId, quantite) {
  const db = await openDatabase();
  const tx = db.transaction(['parametres', 'produits'], 'readwrite');
  const params = tx.objectStore('parametres');
  const brouillon = (await params.get(CLE_INVENTAIRE)) || { cle: CLE_INVENTAIRE, debut: new Date().toISOString(), comptes: {} };
  if (quantite === null || quantite === undefined || Number.isNaN(quantite)) {
    delete brouillon.comptes[produitId];
  } else {
    const produit = await tx.objectStore('produits').get(produitId);
    const deja = brouillon.comptes[produitId];
    brouillon.comptes[produitId] = {
      compte: arrondi2(quantite),
      // On garde le stock du premier comptage si on corrige juste le chiffre.
      stockAuComptage: deja ? deja.stockAuComptage : arrondi2(produit?.stock || 0),
      date: new Date().toISOString(),
    };
  }
  await params.put(brouillon);
  await tx.done;
  return brouillon;
}

export async function abandonnerInventaire() {
  const db = await openDatabase();
  await db.delete('parametres', CLE_INVENTAIRE);
}

// Calcule les écarts d'un comptage (sans rien modifier).
export function calculerEcarts(brouillon, produits) {
  const lignes = [];
  for (const [produitId, c] of Object.entries(brouillon?.comptes || {})) {
    const p = produits.find((x) => x.id === produitId);
    if (!p) continue;
    const prixAchat = p.prixAchat || 0;
    const prix = prixAchat > 0 ? prixAchat : (p.prixVente || 0);
    const ecart = arrondi2(c.compte - c.stockAuComptage);
    lignes.push({
      produitId, nom: p.nom, unite: p.unite || 'Unité',
      stockAuComptage: c.stockAuComptage, compte: c.compte, ecart,
      prix, prixDeVente: !(prixAchat > 0), valeur: Math.round(ecart * prix),
    });
  }
  lignes.sort((a, b) => a.valeur - b.valeur || a.nom.localeCompare(b.nom));
  const valeurManquant = lignes.filter((l) => l.valeur < 0).reduce((s, l) => s + l.valeur, 0);
  const valeurSurplus = lignes.filter((l) => l.valeur > 0).reduce((s, l) => s + l.valeur, 0);
  return {
    lignes,
    nbComptes: lignes.length,
    nbEcarts: lignes.filter((l) => l.ecart !== 0).length,
    valeurManquant, valeurSurplus, valeurNette: valeurManquant + valeurSurplus,
  };
}

// Valide l'inventaire : le stock de chaque produit compté devient la quantité comptée
// (plus les ventes/approvisionnements faits depuis le comptage), et l'inventaire est gardé.
export async function validerInventaire(note = '') {
  const db = await openDatabase();
  const verif = await db.get('parametres', CLE_INVENTAIRE);
  if (!verif || Object.keys(verif.comptes || {}).length === 0) throw new Error('Aucun produit compté.');

  const tx = db.transaction(['parametres', 'produits', 'inventaires', 'journal_audit'], 'readwrite');
  const params = tx.objectStore('parametres');
  const brouillon = await params.get(CLE_INVENTAIRE);

  const produits = [];
  for (const id of Object.keys(brouillon.comptes)) {
    const p = await tx.objectStore('produits').get(id);
    if (p) produits.push(p);
  }
  const resultat = calculerEcarts(brouillon, produits);

  for (const l of resultat.lignes) {
    const p = produits.find((x) => x.id === l.produitId);
    const stockActuel = p.stock || 0;
    const mouvementsDepuis = arrondi2(stockActuel - l.stockAuComptage);
    const nouveauStock = Math.max(0, arrondi2(l.compte + mouvementsDepuis));
    l.stockAvantValidation = stockActuel;
    l.stockApres = nouveauStock;
    if (nouveauStock !== stockActuel) {
      p.stock = nouveauStock;
      await tx.objectStore('produits').put(p);
    }
  }

  // Valeur du stock juste après la correction (tous les produits).
  const tousProduits = await tx.objectStore('produits').getAll();
  const corriges = new Map(produits.map((p) => [p.id, p]));
  const v = calculerValeurStock(tousProduits.map((p) => corriges.get(p.id) || p));
  const { lignes: _lignesValeur, ...valeurStock } = v;

  const maintenant = new Date().toISOString();
  const inventaire = {
    id: crypto.randomUUID(),
    dateHeure: maintenant,
    debut: brouillon.debut,
    note: (note || '').trim(),
    ...resultat,
    valeurStock,
  };
  await tx.objectStore('inventaires').add(inventaire);
  await tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: maintenant, action: 'INVENTAIRE',
    entite: 'inventaire', entiteId: inventaire.id,
    avant: null,
    apres: { nbComptes: resultat.nbComptes, nbEcarts: resultat.nbEcarts, valeurNette: resultat.valeurNette },
    motif: inventaire.note || null, operationId: null,
  });
  await params.delete(CLE_INVENTAIRE);
  await tx.done;
  return inventaire;
}

// Valeur du stock et marge attendue (ce que la boutique gagnerait en vendant tout le stock).
// La marge ne compte que les produits qui ont un prix d'achat : les autres sont listés à part.
export function calculerValeurStock(produits) {
  const lignes = [];
  for (const p of produits) {
    if (p.actif === false) continue;
    const stock = Math.max(0, p.stock || 0);
    if (stock <= 0) continue;
    const prixAchat = p.prixAchat > 0 ? p.prixAchat : 0;
    const prixVente = p.prixVente > 0 ? p.prixVente : 0;
    const valeurVente = Math.round(stock * prixVente);
    const avecPrixAchat = prixAchat > 0;
    const valeurAchat = avecPrixAchat ? Math.round(stock * prixAchat) : null;
    const marge = avecPrixAchat ? valeurVente - valeurAchat : null;
    lignes.push({
      produitId: p.id, nom: p.nom, unite: p.unite || 'Unité', stock, prixAchat, prixVente,
      valeurAchat, valeurVente, marge,
      tauxMarge: avecPrixAchat && valeurAchat > 0 ? Math.round((marge / valeurAchat) * 100) : null,
    });
  }
  lignes.sort((a, b) => (b.marge ?? -Infinity) - (a.marge ?? -Infinity) || a.nom.localeCompare(b.nom));
  const avec = lignes.filter((l) => l.valeurAchat !== null);
  const sans = lignes.filter((l) => l.valeurAchat === null);
  const valeurAchat = avec.reduce((s, l) => s + l.valeurAchat, 0);
  const valeurVenteAvecAchat = avec.reduce((s, l) => s + l.valeurVente, 0);
  return {
    lignes,
    nbProduits: lignes.length,
    valeurAchat,
    valeurVente: lignes.reduce((s, l) => s + l.valeurVente, 0),
    margeAttendue: valeurVenteAvecAchat - valeurAchat,
    tauxMarge: valeurAchat > 0 ? Math.round(((valeurVenteAvecAchat - valeurAchat) / valeurAchat) * 100) : null,
    sansPrixAchat: sans.map((l) => l.nom),
    valeurVenteSansPrixAchat: sans.reduce((s, l) => s + l.valeurVente, 0),
  };
}

export async function lireInventaires() {
  const db = await openDatabase();
  const liste = await db.getAll('inventaires');
  return liste.sort((a, b) => b.dateHeure.localeCompare(a.dateHeure));
}
