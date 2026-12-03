import { useEffect, useState } from 'react';
import { lireVentes, lireLignesVente, lireApprovisionnements } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const formatDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Historique({ onRetour }) {
  const [onglet, setOnglet] = useState('ventes');
  const [ventes, setVentes] = useState([]);
  const [appros, setAppros] = useState([]);
  const [detailVente, setDetailVente] = useState(null);
  const [lignesDetail, setLignesDetail] = useState([]);
  const [filtre, setFiltre] = useState('');

  useEffect(() => {
    (async () => {
      const [v, a] = await Promise.all([lireVentes(), lireApprovisionnements()]);
      setVentes(v.sort((a, b) => new Date(b.dateHeure) - new Date(a.dateHeure)));
      setAppros(a.sort((a, b) => new Date(b.dateHeure) - new Date(a.dateHeure)));
    })();
  }, []);

  async function voirDetail(vente) {
    const lignes = await lireLignesVente(vente.id);
    setLignesDetail(lignes);
    setDetailVente(vente);
  }

  if (detailVente) {
    const v = detailVente;
    const reste = v.montantTotal - v.montantPaye;
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setDetailVente(null)}>← Historique</button>
          <h1>Détail vente</h1>
        </div>
        <div className="carte">
          <div className="ligne">
            <span>Date</span>
            <strong>{formatDate(v.dateHeure)}</strong>
          </div>
          <div className="ligne">
            <span>Client</span>
            <strong>{v.clientNom || 'Comptant'}</strong>
          </div>
          <div className="ligne">
            <span>Type</span>
            <span className={v.statut === 'annule' ? 'badge-annule' : v.typePaiement === 'credit' ? 'badge-credit' : 'badge-comptant'}>
              {v.statut === 'annule' ? 'Annulée' : v.typePaiement === 'credit' ? 'Crédit' : 'Comptant'}
            </span>
          </div>
          <div className="ligne">
            <span>Total</span>
            <strong className="gros">{formatMontant(v.montantTotal)}</strong>
          </div>
          {v.typePaiement === 'credit' && (
            <>
              <div className="ligne">
                <span>Payé</span>
                <span>{formatMontant(v.montantPaye)}</span>
              </div>
              <div className="ligne">
                <span>Reste</span>
                <strong style={{ color: reste > 0 ? '#dc2626' : '#16a34a' }}>{formatMontant(reste)}</strong>
              </div>
            </>
          )}
        </div>

        <h2>Articles</h2>
        {lignesDetail.map(l => (
          <div className="ligne" key={l.id}>
            <span style={{ flex: 1 }}>{l.nomProduit}</span>
            <span>{l.quantite} × {formatMontant(l.prixUnitaire)}</span>
            <strong style={{ width: 100, textAlign: 'right' }}>{formatMontant(l.quantite * l.prixUnitaire)}</strong>
          </div>
        ))}
      </main>
    );
  }

  const ventesFiltrees = filtre
    ? ventes.filter(v => (v.clientNom || '').toLowerCase().includes(filtre.toLowerCase()))
    : ventes;

  const approsFiltres = filtre
    ? appros.filter(a => (a.nomProduit || '').toLowerCase().includes(filtre.toLowerCase()))
    : appros;

  return (
    <main>
      <div className="entete">
        <button className="secondaire petit" onClick={() => onRetour()}>← Accueil</button>
        <h1>📋 Historique</h1>
      </div>

      <div className="onglets">
        <button className={onglet === 'ventes' ? 'actif' : ''} onClick={() => setOnglet('ventes')}>Ventes ({ventes.length})</button>
        <button className={onglet === 'appros' ? 'actif' : ''} onClick={() => setOnglet('appros')}>Approvisionnements ({appros.length})</button>
      </div>

      <div className="bloc-recherche">
        <input value={filtre} onChange={e => setFiltre(e.target.value)}
          placeholder={onglet === 'ventes' ? '🔍 Filtrer par client...' : '🔍 Filtrer par produit...'} />
      </div>

      {onglet === 'ventes' && (
        ventesFiltrees.length === 0
          ? <p className="info" style={{ textAlign: 'center' }}>Aucune vente enregistrée.</p>
          : ventesFiltrees.map(v => (
            <div className="carte" key={v.id} onClick={() => voirDetail(v)} style={{ cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{v.clientNom || 'Comptant'}</strong>
                <span className={v.statut === 'annule' ? 'badge-annule' : v.typePaiement === 'credit' ? 'badge-credit' : 'badge-comptant'}>
                  {v.statut === 'annule' ? 'Annulée' : v.typePaiement === 'credit' ? 'Crédit' : 'Comptant'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                <span className="info">{formatDate(v.dateHeure)}</span>
                <strong>{formatMontant(v.montantTotal)}</strong>
              </div>
              {v.typePaiement === 'credit' && v.montantTotal - v.montantPaye > 0 && (
                <span className="info" style={{ color: '#dc2626' }}>Reste : {formatMontant(v.montantTotal - v.montantPaye)}</span>
              )}
            </div>
          ))
      )}

      {onglet === 'appros' && (
        approsFiltres.length === 0
          ? <p className="info" style={{ textAlign: 'center' }}>Aucun approvisionnement enregistré.</p>
          : approsFiltres.map(a => (
            <div className="carte" key={a.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong>+{a.quantite} {a.nomProduit}</strong>
                {a.prixAchat > 0 && <span>{formatMontant(a.prixAchat)}/u</span>}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                <span className="info">{formatDate(a.dateHeure)}</span>
                {a.fournisseur && <span className="info">{a.fournisseur}</span>}
              </div>
            </div>
          ))
      )}
    </main>
  );
}
