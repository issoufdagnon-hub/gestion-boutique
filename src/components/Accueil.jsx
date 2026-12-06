import { useEffect, useState } from 'react';
import { lireVentes, lireProduits, lireClients, lireLignesVente } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const aujourdHui = () => new Date().toISOString().slice(0, 10);

export default function Accueil({ rappel, message, onNaviguer, onSauvegarder, onRestaurer }) {
  const [stats, setStats] = useState(null);
  const [alertesStock, setAlertesStock] = useState([]);

  useEffect(() => {
    (async () => {
      const [ventes, produits, clients] = await Promise.all([lireVentes(), lireProduits(), lireClients()]);
      const today = aujourdHui();
      const ventesJour = ventes.filter(v => v.statut === 'actif' && v.dateHeure.startsWith(today));
      const totalJour = ventesJour.reduce((s, v) => s + v.montantTotal, 0);
      const encaisseJour = ventesJour.reduce((s, v) => s + (v.montantPaye || 0), 0);

      // Bénéfices du jour (proportionnel au montant payé)
      // Crédit non payé = pas de bénéfice, crédit partiellement payé = bénéfice partiel
      let beneficeJour = 0;
      for (const v of ventesJour) {
        const lignes = await lireLignesVente(v.id);
        let beneficeBrut = 0;
        for (const l of lignes) {
          beneficeBrut += l.quantite * (l.prixUnitaire - (l.prixAchat || 0));
        }
        // Ratio payé : si montantTotal = 10000 et montantPaye = 5000 → ratio = 0.5
        const ratio = v.montantTotal > 0 ? Math.min(1, (v.montantPaye || 0) / v.montantTotal) : 1;
        beneficeJour += Math.round(beneficeBrut * ratio);
      }

      // Dettes clients
      const ventesCredit = ventes.filter(v => v.statut === 'actif' && v.montantPaye < v.montantTotal);
      const totalDettes = ventesCredit.reduce((s, v) => s + (v.montantTotal - v.montantPaye), 0);

      // Stock faible (< 5)
      const stockBas = produits.filter(p => p.actif && p.stock < 5);

      setStats({
        ventesJour: ventesJour.length,
        totalJour,
        encaisseJour,
        beneficeJour,
        totalProduits: produits.filter(p => p.actif).length,
        totalClients: clients.length,
        totalDettes,
        creditJour: totalJour - encaisseJour,
      });
      setAlertesStock(stockBas);
    })();
  }, []);

  return (
    <main>
      <h1>🏪 Gestion Boutique</h1>

      {message && <div className="carte" style={{ textAlign: 'center' }}>{message}</div>}
      {rappel && <div className="carte rappel">{rappel}</div>}

      {stats && (
        <>
          <div className="grille">
            <div className="carte">
              <span className="info">Ventes du jour</span>
              <div className="gros">{stats.ventesJour}</div>
              <span className="info">{formatMontant(stats.totalJour)}</span>
            </div>
            <div className="carte">
              <span className="info">Encaissé</span>
              <div className="gros pos">{formatMontant(stats.encaisseJour)}</div>
              {stats.creditJour > 0 && <span className="info neg">Crédit : {formatMontant(stats.creditJour)}</span>}
            </div>
          </div>
          <div className="grille" style={{ marginTop: 8 }}>
            <div className="carte">
              <span className="info">Bénéfices du jour</span>
              <div className="gros pos">{formatMontant(stats.beneficeJour)}</div>
            </div>
            <div className="carte">
              <span className="info">Produits</span>
              <div className="gros">{stats.totalProduits}</div>
            </div>
          </div>
          <div className="grille" style={{ marginTop: 8 }}>
            <div className="carte">
              <span className="info">Dettes clients</span>
              <div className="gros neg">{formatMontant(stats.totalDettes)}</div>
            </div>
            <div className="carte">
              <span className="info">Clients</span>
              <div className="gros">{stats.totalClients}</div>
            </div>
          </div>
        </>
      )}

      {alertesStock.length > 0 && (
        <div className="carte alerte">
          ⚠️ Stock faible : {alertesStock.map(p => `${p.nom} (${p.stock})`).join(', ')}
        </div>
      )}

      <div className="grille-accueil">
        <button onClick={() => onNaviguer('vente')}>🛒 Nouvelle vente</button>
        <button onClick={() => onNaviguer('produits')}>📦 Produits</button>
        <button onClick={() => onNaviguer('clients')}>👥 Clients</button>
        <button onClick={() => onNaviguer('appro')}>🚚 Approvisionner</button>
        <button onClick={() => onNaviguer('historique')}>📋 Historique</button>
        <button onClick={() => onNaviguer('parametres')}>⚙️ Paramètres</button>
      </div>

      <div className="actions-haut">
        <button className="secondaire" onClick={onSauvegarder}>💾 Sauvegarder</button>
        <button className="secondaire" onClick={onRestaurer}>📂 Restaurer</button>
      </div>
    </main>
  );
}
