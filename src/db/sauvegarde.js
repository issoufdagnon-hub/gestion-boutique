// sauvegarde.js : sauvegarde, rappel et restauration pour Gestion Boutique.
import { openDatabase } from './database.js';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const APPLICATION = 'GESTION_BOUTIQUE';
export const FORMAT = 1;
const FORMATS_LISIBLES = [1];
const MAGASINS = ['produits', 'ventes', 'lignesVente', 'approvisionnements', 'clients', 'paiements', 'operations', 'journal_audit', 'inventaires'];
const JOURS_RAPPEL = 7;
const OPS_RAPPEL = 50;
const enc = new TextEncoder();

export async function sha256Hex(texte) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(texte));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function journaliser(trace) {
  const db = await openDatabase();
  await db.add('journal_audit', { id: crypto.randomUUID(), dateHeure: new Date().toISOString(), operationId: null, motif: null, avant: null, apres: null, ...trace });
}

export async function construireSauvegarde() {
  const db = await openDatabase();
  const donnees = {};
  for (const m of MAGASINS) {
    donnees[m] = await db.getAll(m);
  }
  const contenu = JSON.stringify(donnees);
  const date = new Date().toISOString();
  return {
    application: APPLICATION, format: FORMAT, date,
    nombreEntrees: donnees.journal_audit.length,
    nombreVentes: donnees.ventes.length,
    nombreProduits: donnees.produits.length,
    contenu, empreinte: await sha256Hex(contenu),
  };
}

export async function produireFichier(prefixe) {
  const s = await construireSauvegarde();
  const contenuFichier = JSON.stringify(s);
  const nom = `BOUTIQUE_${prefixe}_${s.date.slice(0, 10)}_${s.date.slice(11, 13)}h${s.date.slice(14, 16)}.json`;

  if (Capacitor.isNativePlatform()) {
    const ecrit = await Filesystem.writeFile({
      path: nom, data: contenuFichier, directory: Directory.Cache, encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: 'Sauvegarde Gestion Boutique', url: ecrit.uri, dialogTitle: 'Enregistrer la sauvegarde' });
    } catch { return null; }
    return s;
  }

  const blob = new Blob([contenuFichier], { type: 'application/json' });
  const fichier = new File([blob], nom, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: 'Sauvegarde Gestion Boutique' });
    } catch (e) {
      if (e.name === 'AbortError') return null;
      telechargerAncre(blob, nom);
    }
  } else {
    telechargerAncre(blob, nom);
  }
  return s;
}

function telechargerAncre(blob, nom) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function sauvegarderManuellement() {
  const s = await produireFichier('MANUEL');
  if (!s) return false;
  const db = await openDatabase();
  await db.put('parametres', { cle: 'derniereSauvegarde', date: s.date, nombre: s.nombreVentes });
  await journaliser({ action: 'SAUVEGARDE', entite: 'parametre', entiteId: 'sauvegarde', apres: { nombreVentes: s.nombreVentes } });
  return true;
}

export async function rappelSauvegarde() {
  const db = await openDatabase();
  const d = await db.get('parametres', 'derniereSauvegarde');
  if (!d) return 'Aucune sauvegarde n’a encore été faite. Faites-en une dès maintenant.';
  const jours = (Date.now() - Date.parse(d.date)) / 86400000;
  const ventes = await db.getAll('ventes');
  const ops = ventes.filter((v) => v.dateHeure > d.date).length;
  if (jours >= JOURS_RAPPEL || ops >= OPS_RAPPEL) {
    return `Pensez à sauvegarder : dernière sauvegarde il y a ${Math.floor(jours)} jour(s), ${ops} vente(s) depuis.`;
  }
  return '';
}

export async function verifierFichier(texte) {
  let s;
  try { s = JSON.parse(texte); } catch { throw new Error('Fichier illisible : ce n’est pas une sauvegarde valide.'); }
  if (s.application !== APPLICATION || !FORMATS_LISIBLES.includes(s.format)) throw new Error('Ce fichier ne correspond pas à cette application.');
  if (typeof s.contenu !== 'string' || typeof s.empreinte !== 'string') throw new Error('Structure de la sauvegarde incorrecte.');
  if ((await sha256Hex(s.contenu)) !== s.empreinte) throw new Error('Fichier altéré ou incomplet. Restauration annulée.');

  const donnees = JSON.parse(s.contenu);
  const listes = {};
  for (const m of MAGASINS) {
    listes[m] = donnees[m] ?? [];
    if (!Array.isArray(listes[m])) throw new Error('Structure des données incorrecte.');
  }

  return { ...listes, date: s.date, nombreVentes: listes.ventes.length, nombreProduits: listes.produits.length };
}

export async function restaurer(v) {
  const db = await openDatabase();
  const tx = db.transaction([...MAGASINS, 'parametres'], 'readwrite');
  const taches = [];
  for (const m of MAGASINS) {
    const store = tx.objectStore(m);
    taches.push(store.clear());
    for (const e of v[m]) taches.push(store.add(e));
  }
  const params = tx.objectStore('parametres');
  taches.push(params.delete('pin'));
  taches.push(params.delete('inventaireEnCours'));
  taches.push(params.put({ cle: 'tentatives', echecs: 0, dernier: 0 }));
  taches.push(params.put({ cle: 'derniereSauvegarde', date: v.date, nombre: v.nombreVentes }));
  taches.push(tx.objectStore('journal_audit').add({
    id: crypto.randomUUID(), dateHeure: new Date().toISOString(), action: 'RESTAURATION',
    entite: 'parametre', entiteId: 'sauvegarde', avant: null, apres: { dateSauvegarde: v.date }, motif: null, operationId: null,
  }));
  await Promise.all(taches);
  await tx.done;
}
