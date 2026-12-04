import { useEffect, useState } from 'react';
import { lireVentes, lireLignesVente, lireApprovisionnements } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const formatDate = (d) => {
  const dt = new Date(d);
  return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    '\n' + dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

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
            <strong>{new Date(v.dateHeure).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</strong>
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
          placeholder={onglet === 'ventes' ? '🔍 Rechercher un nom ou un numéro' : '🔍 Filtrer par produit...'} />
      </div>

      {onglet === 'ventes' && (
        <>
          <div className="tableau-entete">
            <span className="col-client">CLIENT</span>
            <span className="col-montant">MONTANT</span>
            <span className="col-reste">RESTANT</span>
            <span className="col-date">DATE</span>
            <span className="col-etat"></span>
          </div>

          <div className="liste-transferts">
            {ventesFiltrees.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucune vente enregistrée.</p>}
            {ventesFiltrees.map(v => {
              const reste = v.montantTotal - (v.montantPaye || 0);
              const estAnnule = v.statut === 'annule';
              const estPaye = reste <= 0 && !estAnnule;
              const dt = new Date(v.dateHeure);
              const dateStr = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
              const heureStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

              return (
                <div className={`ligne-transfert ${estAnnule ? 'ligne-annulee' : ''}`} key={v.id} onClick={() => voirDetail(v)}>
                  <div className="col-client">
                    <strong>{v.clientNom || 'Comptant'}</strong>
                    {v.typePaiement === 'credit' && reste > 0 && (
                      <span className="alerte-retard">Crédit en cours</span>
                    )}
                  </div>
                  <div className="col-montant">
                    <span className="montant-envoye">{formatMontant(v.montantTotal)}</span>
                  </div>
                  <div className="col-reste">
                    <span>{reste > 0 ? formatMontant(reste) : '0 FCFA'}</span>
                  </div>
                  <div className="col-date">
                    <span>{dateStr}</span>
                    <span className="heure">{heureStr}</span>
                  </div>
                  <div className="col-etat">
                    <span className={`point ${estAnnule ? 'point-gris' : estPaye ? 'point-vert' : 'point-rouge'}`}></span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {onglet === 'appros' && (
        <>
          <div className="tableau-entete">
            <span className="col-client">PRODUIT</span>
            <span className="col-montant">QTÉ</span>
            <span className="col-reste">COÛT</span>
            <span className="col-date">DATE</span>
            <span className="col-etat"></span>
          </div>

          <div className="liste-transferts">
            {approsFiltres.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun approvisionnement.</p>}
            {approsFiltres.map(a => {
              const dt = new Date(a.dateHeure);
              const dateStr = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
              const heureStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

              return (
                <div className="ligne-transfert" key={a.id}>
                  <div className="col-client">
                    <strong>{a.nomProduit}</strong>
                    {a.fournisseur && <span className="info">{a.fournisseur}</span>}
                  </div>
                  <div className="col-montant">
                    <span className="montant-envoye">+{a.quantite}</span>
                  </div>
                  <div className="col-reste">
                    <span>{a.coutTotal > 0 ? formatMontant(a.coutTotal) : '-'}</span>
                  </div>
                  <div className="col-date">
                    <span>{dateStr}</span>
                    <span className="heure">{heureStr}</span>
                  </div>
                  <div className="col-etat">
                    <span className="point point-vert"></span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
