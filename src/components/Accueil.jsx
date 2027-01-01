import { useEffect, useState } from 'react';
import { estStockBas } from '../stock.js';
import { lireVentes, lireProduits, lireClients, lireLignesVente, lireApprovisionnements } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const aujourdHui = () => new Date().toISOString().slice(0, 10);
const formatDate = (d) => {
  const dt = new Date(d);
  return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    ' ' + dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

export default function Accueil({ rappel, message, onNaviguer, onSauvegarder, onRestaurer }) {
  const [stats, setStats] = useState(null);
  const [alertesStock, setAlertesStock] = useState([]);
  const [vueDetail, setVueDetail] = useState(null); // { titre, lignes: [{label, montant, date, detail}] }
  const [toutesVentes, setToutesVentes] = useState([]);
  const [tousClients, setTousClients] = useState([]);
  const [tousProduits, setTousProduits] = useState([]);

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

      // Stock faible : seuil choisi pour chaque produit (5 par défaut)
      const stockBas = produits.filter(p => p.actif !== false && estStockBas(p));

      setToutesVentes(ventes);
      setTousClients(clients);
      setTousProduits(produits);
      setStats({
        ventesJour: ventesJour.length,
        totalJour,
        encaisseJour,
        beneficeJour,
        totalProduits: produits.filter(p => p.actif).length,
        totalClients: clients.length,
        totalDettes,
        creditJour: totalJour - encaisseJour,
        ventesJourListe: ventesJour,
        ventesCredit,
      });
      setAlertesStock(stockBas);
    })();
  }, []);

  function voirVentesJour() {
    if (!stats) return;
    const lignes = stats.ventesJourListe.map(v => ({
      label: v.clientNom || 'Comptant',
      montant: formatMontant(v.montantTotal),
      date: formatDate(v.dateHeure),
      detail: v.typePaiement === 'credit' ? `Payé: ${formatMontant(v.montantPaye)}` : 'Comptant',
      couleur: v.montantPaye >= v.montantTotal ? '#16a34a' : '#dc2626',
    }));
    setVueDetail({ titre: `📊 Ventes du jour (${lignes.length})`, lignes, total: formatMontant(stats.totalJour) });
  }

  function voirEncaisse() {
    if (!stats) return;
    const lignes = stats.ventesJourListe.filter(v => v.montantPaye > 0).map(v => ({
      label: v.clientNom || 'Comptant',
      montant: formatMontant(v.montantPaye),
      date: formatDate(v.dateHeure),
      detail: v.typePaiement === 'credit' ? 'Crédit (partiel)' : 'Comptant',
      couleur: '#16a34a',
    }));
    setVueDetail({ titre: `💰 Encaissé aujourd'hui`, lignes, total: formatMontant(stats.encaisseJour) });
  }

  function voirBenefices() {
    if (!stats) return;
    const lignes = stats.ventesJourListe.map(v => {
      const ratio = v.montantTotal > 0 ? Math.min(1, (v.montantPaye || 0) / v.montantTotal) : 1;
      return {
        label: v.clientNom || 'Comptant',
        montant: formatMontant(v.montantTotal),
        date: formatDate(v.dateHeure),
        detail: ratio < 1 ? `Payé ${Math.round(ratio * 100)}%` : 'Payé',
        couleur: ratio >= 1 ? '#16a34a' : '#f59e0b',
      };
    });
    setVueDetail({ titre: `📈 Bénéfices du jour`, lignes, total: formatMontant(stats.beneficeJour) });
  }

  function voirProduits() {
    const actifs = tousProduits.filter(p => p.actif !== false);
    const lignes = actifs.sort((a, b) => a.nom.localeCompare(b.nom)).map(p => ({
      label: p.nom,
      montant: formatMontant(p.prixVente || 0),
      date: `Stock: ${p.stock}`,
      detail: p.prixAchat ? `Achat: ${formatMontant(p.prixAchat)}` : '',
      couleur: estStockBas(p) ? '#dc2626' : '#16a34a',
    }));
    setVueDetail({ titre: `📦 Produits (${lignes.length})`, lignes });
  }

  function voirDettes() {
    if (!stats) return;
    const lignes = stats.ventesCredit.map(v => ({
      label: v.clientNom || 'Client',
      montant: formatMontant(v.montantTotal - v.montantPaye),
      date: formatDate(v.dateHeure),
      detail: `Total: ${formatMontant(v.montantTotal)} — Payé: ${formatMontant(v.montantPaye)}`,
      couleur: '#dc2626',
    }));
    setVueDetail({ titre: `💳 Dettes clients`, lignes, total: formatMontant(stats.totalDettes) });
  }

  function voirClients() {
    const lignes = tousClients.sort((a, b) => a.nom.localeCompare(b.nom)).map(c => ({
      label: c.nom,
      montant: c.telephone || '',
      date: '',
      detail: '',
      couleur: '#1e40af',
    }));
    setVueDetail({ titre: `👥 Clients (${lignes.length})`, lignes });
  }

  // === VUE DETAIL ===
  if (vueDetail) {
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setVueDetail(null)}>← Accueil</button>
          <h1>{vueDetail.titre}</h1>
        </div>

        {vueDetail.total && (
          <div className="carte" style={{ textAlign: 'center', marginBottom: 10 }}>
            <span className="info">Total</span>
            <div className="gros pos">{vueDetail.total}</div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {vueDetail.lignes.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun élément.</p>}
          {vueDetail.lignes.map((l, i) => (
            <div key={i} style={{
              background: '#fff', borderRadius: 12, padding: '10px 14px',
              boxShadow: '0 1px 4px rgba(0,0,0,.08)', borderLeft: `4px solid ${l.couleur || '#1e40af'}`,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600, fontSize: 15 }}>{l.label}</span>
                <span style={{ fontWeight: 700, color: l.couleur || '#1e40af' }}>{l.montant}</span>
              </div>
              {(l.date || l.detail) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                  <span style={{ fontSize: 12, color: '#6b7280' }}>{l.date}</span>
                  <span style={{ fontSize: 12, color: '#6b7280' }}>{l.detail}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
    );
  }

  return (
    <main>
      <h1>🏪 Gestion Boutique</h1>

      {message && <div className="carte" style={{ textAlign: 'center' }}>{message}</div>}
      {rappel && <div className="carte rappel">{rappel}</div>}

      {stats && (
        <>
          <div className="grille">
            <div className="carte" onClick={voirVentesJour} style={{ cursor: 'pointer' }}>
              <span className="info">Ventes du jour</span>
              <div className="gros">{stats.ventesJour}</div>
              <span className="info">{formatMontant(stats.totalJour)}</span>
            </div>
            <div className="carte" onClick={voirEncaisse} style={{ cursor: 'pointer' }}>
              <span className="info">Encaissé</span>
              <div className="gros pos">{formatMontant(stats.encaisseJour)}</div>
              {stats.creditJour > 0 && <span className="info neg">Crédit : {formatMontant(stats.creditJour)}</span>}
            </div>
          </div>
          <div className="grille" style={{ marginTop: 8 }}>
            <div className="carte" onClick={voirBenefices} style={{ cursor: 'pointer' }}>
              <span className="info">Bénéfices du jour</span>
              <div className="gros pos">{formatMontant(stats.beneficeJour)}</div>
            </div>
            <div className="carte" onClick={voirProduits} style={{ cursor: 'pointer' }}>
              <span className="info">Produits</span>
              <div className="gros">{stats.totalProduits}</div>
            </div>
          </div>
          <div className="grille" style={{ marginTop: 8 }}>
            <div className="carte" onClick={voirDettes} style={{ cursor: 'pointer' }}>
              <span className="info">Dettes clients</span>
              <div className="gros neg">{formatMontant(stats.totalDettes)}</div>
            </div>
            <div className="carte" onClick={voirClients} style={{ cursor: 'pointer' }}>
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
        <button onClick={() => onNaviguer('inventaire')}>🧮 Inventaire</button>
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
