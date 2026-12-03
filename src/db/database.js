// database.js : structure de la base IndexedDB pour Gestion Boutique.
import { openDB } from 'idb';

export const NOM_BASE = 'gestionboutique';
export const VERSION_BASE = 1;

export function openDatabase() {
  return openDB(NOM_BASE, VERSION_BASE, {
    upgrade(db) {
      // Produits : catalogue de la boutique.
      const produits = db.createObjectStore('produits', { keyPath: 'id' });
      produits.createIndex('nom', 'nom');
      produits.createIndex('categorie', 'categorie');

      // Ventes : chaque vente enregistrée.
      const ventes = db.createObjectStore('ventes', { keyPath: 'id' });
      ventes.createIndex('dateHeure', 'dateHeure');
      ventes.createIndex('clientId', 'clientId');

      // Lignes de vente : détail de chaque produit vendu (lié à une vente).
      const lignesVente = db.createObjectStore('lignesVente', { keyPath: 'id' });
      lignesVente.createIndex('venteId', 'venteId');
      lignesVente.createIndex('produitId', 'produitId');

      // Approvisionnements : achats de stock chez le grossiste.
      const appros = db.createObjectStore('approvisionnements', { keyPath: 'id' });
      appros.createIndex('dateHeure', 'dateHeure');
      appros.createIndex('produitId', 'produitId');

      // Clients : personnes qui achètent (utile pour le crédit).
      const clients = db.createObjectStore('clients', { keyPath: 'id' });
      clients.createIndex('nom', 'nom');

      // Paiements : versements des clients (pour le crédit).
      const paiements = db.createObjectStore('paiements', { keyPath: 'id' });
      paiements.createIndex('venteId', 'venteId');
      paiements.createIndex('clientId', 'clientId');
      paiements.createIndex('dateHeure', 'dateHeure');

      // Anti-doublon.
      db.createObjectStore('operations', { keyPath: 'cleIdempotence' });

      // Journal d'audit.
      const audit = db.createObjectStore('journal_audit', { keyPath: 'id' });
      audit.createIndex('dateHeure', 'dateHeure');

      // Paramètres : PIN, activation, sauvegarde.
      db.createObjectStore('parametres', { keyPath: 'cle' });
    },
  });
}
