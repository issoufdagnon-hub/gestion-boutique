import { useEffect, useState } from 'react';
import { lireVentes, lireLignesVente, lireApprovisionnements, annulerVente } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const formatDate = (d) => {
  const dt = new Date(d);
  return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    '\n' + dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

function calculerResume(ventes) {
  const maintenant = new Date();
  const debutJour = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  const jourSemaine = maintenant.getDay() === 0 ? 6 : maintenant.getDay() - 1; // Lundi = 0
  const debutSemaine = new Date(debutJour);
  debutSemaine.setDate(debutSemaine.getDate() - jourSemaine);
  const debutMois = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);

  const actives = ventes.filter(v => v.statut !== 'annule');
  let jour = 0, semaine = 0, mois = 0;
  let nJour = 0, nSemaine = 0, nMois = 0;

  for (const v of actives) {
    const d = new Date(v.dateHeure);
    if (d >= debutMois) { mois += v.montantTotal; nMois++; }
    if (d >= debutSemaine) { semaine += v.montantTotal; nSemaine++; }
    if (d >= debutJour) { jour += v.montantTotal; nJour++; }
  }
  return { jour, semaine, mois, nJour, nSemaine, nMois };
}

export default function Historique({ onRetour }) {
  const [onglet, setOnglet] = useState('ventes');
  const [ventes, setVentes] = useState([]);
  const [appros, setAppros] = useState([]);
  const [detailVente, setDetailVente] = useState(null);
  const [lignesDetail, setLignesDetail] = useState([]);
  const [filtre, setFiltre] = useState('');
  const [msg, setMsg] = useState('');

  async function charger() {
    const [v, a] = await Promise.all([lireVentes(), lireApprovisionnements()]);
    setVentes(v.sort((a, b) => new Date(b.dateHeure) - new Date(a.dateHeure)));
    setAppros(a.sort((a, b) => new Date(b.dateHeure) - new Date(a.dateHeure)));
  }

  useEffect(() => { charger(); }, []);

  const resume = calculerResume(ventes);

  async function voirDetail(vente) {
    const lignes = await lireLignesVente(vente.id);
    setLignesDetail(lignes);
    setDetailVente(vente);
    setMsg('');
  }

  async function confirmerAnnulation(vente) {
    const motif = window.prompt('Motif de l\'annulation (retour produit, erreur…) :');
    if (!motif) return;
    if (!window.confirm(`Annuler cette vente de ${formatMontant(vente.montantTotal)} ?\n\nLe stock sera restauré.\nMotif : ${motif}`)) return;
    try {
      await annulerVente(vente.id, motif);
      await charger();
      // Recharger le détail avec le statut mis à jour
      const venteMaj = ventes.find(v => v.id === vente.id);
      if (venteMaj) {
        setDetailVente({ ...vente, statut: 'annule', motifAnnulation: motif });
      } else {
        setDetailVente(null);
      }
      setMsg('✅ Vente annulée. Le stock a été restauré.');
    } catch (err) {
      setMsg('❌ ' + err.message);
    }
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

        {msg && (
          <div style={{
            background: msg.startsWith('✅') ? '#f0fdf4' : '#fef2f2',
            border: `1px solid ${msg.startsWith('✅') ? '#86efac' : '#fca5a5'}`,
            borderRadius: 10, padding: 10, textAlign: 'center',
            color: msg.startsWith('✅') ? '#047857' : '#dc2626',
            fontSize: 14, margin: '12px 0',
          }}>{msg}</div>
        )}

        {/* Bouton annuler la vente (si pas déjà annulée) */}
        {v.statut !== 'annule' && (
          <button onClick={() => confirmerAnnulation(v)} style={{
            marginTop: 14, background: '#dc2626', color: '#fff', padding: '12px 0',
            fontSize: 15, fontWeight: 700, borderRadius: 10, width: '100%',
          }}>❌ Annuler cette vente (retour / erreur)</button>
        )}

        {v.statut === 'annule' && (
          <div style={{
            marginTop: 14, background: '#f3f4f6', borderRadius: 10, padding: 12, textAlign: 'center',
          }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#6b7280' }}>🚫 Vente annulée</div>
            {v.motifAnnulation && <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>Motif : {v.motifAnnulation}</div>}
          </div>
        )}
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

      {onglet === 'ventes' && (
        <div style={{ background: '#fff', borderRadius: 14, padding: 14, margin: '10px 0', boxShadow: '0 1px 3px rgba(0,0,0,.08)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #93c5fd' }}>
                <th style={{ textAlign: 'left', padding: '6px 8px', color: '#1e40af', fontSize: 12 }}>PÉRIODE</th>
                <th style={{ textAlign: 'center', padding: '6px 8px', color: '#1e40af', fontSize: 12 }}>VENTES</th>
                <th style={{ textAlign: 'right', padding: '6px 8px', color: '#1e40af', fontSize: 12 }}>TOTAL</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
                <td style={{ padding: '10px 8px', fontWeight: 600 }}>📅 Aujourd'hui</td>
                <td style={{ textAlign: 'center', padding: '10px 8px' }}>{resume.nJour}</td>
                <td style={{ textAlign: 'right', padding: '10px 8px', fontWeight: 700, color: '#1e40af' }}>{formatMontant(resume.jour)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid #e5e7eb', background: '#f0f9ff' }}>
                <td style={{ padding: '10px 8px', fontWeight: 600 }}>📆 Cette semaine</td>
                <td style={{ textAlign: 'center', padding: '10px 8px' }}>{resume.nSemaine}</td>
                <td style={{ textAlign: 'right', padding: '10px 8px', fontWeight: 700, color: '#1e40af' }}>{formatMontant(resume.semaine)}</td>
              </tr>
              <tr>
                <td style={{ padding: '10px 8px', fontWeight: 600 }}>🗓️ Ce mois</td>
                <td style={{ textAlign: 'center', padding: '10px 8px' }}>{resume.nMois}</td>
                <td style={{ textAlign: 'right', padding: '10px 8px', fontWeight: 700, color: '#1e40af', fontSize: 16 }}>{formatMontant(resume.mois)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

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
