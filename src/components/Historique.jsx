import { useEffect, useState } from 'react';
import { lireVentes, lireLignesVente, lireApprovisionnements, annulerVente, corrigerPaiementVente } from '../db/repository.js';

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
  const [modifPaiement, setModifPaiement] = useState(false);
  const [nouveauMontant, setNouveauMontant] = useState('');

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

  async function corrigerMontant(vente) {
    const montant = parseInt(nouveauMontant, 10);
    if (isNaN(montant) || montant < 0) return setMsg('❌ Montant invalide');
    if (montant > vente.montantTotal) return setMsg('❌ Le montant payé ne peut pas dépasser le total');
    const motif = window.prompt('Motif de la correction :');
    if (!motif) return;
    try {
      await corrigerPaiementVente(vente.id, montant, motif);
      await charger();
      setDetailVente({ ...vente, montantPaye: montant, typePaiement: montant >= vente.montantTotal ? 'comptant' : 'credit' });
      setModifPaiement(false);
      setNouveauMontant('');
      setMsg('✅ Paiement modifié avec succès');
    } catch (err) {
      setMsg('❌ ' + err.message);
    }
  }

  function genererFactureTexte(v, lignes) {
    const dt = new Date(v.dateHeure);
    const dateTxt = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const heureTxt = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const reste = v.montantTotal - v.montantPaye;

    let txt = `🧾 *FACTURE*\n`;
    txt += `━━━━━━━━━━━━━━━━\n`;
    txt += `📅 Date : ${dateTxt} à ${heureTxt}\n`;
    txt += `👤 Client : ${v.clientNom || 'Comptant'}\n`;
    txt += `━━━━━━━━━━━━━━━━\n\n`;
    txt += `📦 *Articles :*\n`;

    for (const l of lignes) {
      txt += `  • ${l.nomProduit}\n`;
      txt += `    ${l.quantite} × ${formatMontant(l.prixUnitaire)} = ${formatMontant(l.quantite * l.prixUnitaire)}\n`;
    }

    txt += `\n━━━━━━━━━━━━━━━━\n`;
    txt += `💰 *TOTAL : ${formatMontant(v.montantTotal)}*\n`;

    if (v.typePaiement === 'credit') {
      txt += `✅ Payé : ${formatMontant(v.montantPaye)}\n`;
      if (reste > 0) {
        txt += `❌ Reste à payer : ${formatMontant(reste)}\n`;
      }
    } else {
      txt += `✅ Payé comptant\n`;
    }

    txt += `━━━━━━━━━━━━━━━━\n`;
    txt += `Merci pour votre achat ! 🙏`;
    return txt;
  }

  function envoyerWhatsApp(v, lignes) {
    const texte = genererFactureTexte(v, lignes);
    const url = `https://wa.me/?text=${encodeURIComponent(texte)}`;
    window.open(url, '_blank');
  }

  if (detailVente) {
    const v = detailVente;
    const reste = v.montantTotal - v.montantPaye;
    const dt = new Date(v.dateHeure);
    const dateTxt = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const heureTxt = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setDetailVente(null)}>← Historique</button>
          <h1>🧾 Facture</h1>
        </div>

        {/* En-tête facture */}
        <div style={{
          background: '#fff', borderRadius: 16, padding: 16, margin: '0 0 12px',
          boxShadow: '0 2px 8px rgba(0,0,0,.1)', border: '2px solid #1e40af',
        }}>
          <div style={{ textAlign: 'center', marginBottom: 12 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#1e40af' }}>🏪 Gestion Boutique</div>
            <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>FACTURE DE VENTE</div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 10 }}>
            <div>
              <div style={{ color: '#6b7280' }}>📅 Date</div>
              <strong>{dateTxt} à {heureTxt}</strong>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: '#6b7280' }}>👤 Client</div>
              <strong>{v.clientNom || 'Comptant'}</strong>
            </div>
          </div>

          {v.statut === 'annule' && (
            <div style={{
              background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8,
              padding: 8, textAlign: 'center', marginBottom: 10,
            }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#dc2626' }}>🚫 VENTE ANNULÉE</span>
              {v.motifAnnulation && <div style={{ fontSize: 12, color: '#9ca3af' }}>Motif : {v.motifAnnulation}</div>}
            </div>
          )}

          {/* Tableau des articles */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginTop: 6 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #93c5fd' }}>
                <th style={{ textAlign: 'left', padding: '6px 4px', color: '#1e40af', fontSize: 11 }}>ARTICLE</th>
                <th style={{ textAlign: 'center', padding: '6px 4px', color: '#1e40af', fontSize: 11 }}>QTÉ</th>
                <th style={{ textAlign: 'right', padding: '6px 4px', color: '#1e40af', fontSize: 11 }}>P.U.</th>
                <th style={{ textAlign: 'right', padding: '6px 4px', color: '#1e40af', fontSize: 11 }}>TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {lignesDetail.map(l => (
                <tr key={l.id} style={{ borderBottom: '1px solid #e5e7eb' }}>
                  <td style={{ padding: '8px 4px', fontWeight: 500 }}>{l.nomProduit}</td>
                  <td style={{ textAlign: 'center', padding: '8px 4px' }}>{l.quantite}</td>
                  <td style={{ textAlign: 'right', padding: '8px 4px', fontSize: 12 }}>{formatMontant(l.prixUnitaire)}</td>
                  <td style={{ textAlign: 'right', padding: '8px 4px', fontWeight: 700 }}>{formatMontant(l.quantite * l.prixUnitaire)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Total */}
          <div style={{
            borderTop: '2px solid #1e40af', marginTop: 8, paddingTop: 10,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <span style={{ fontSize: 16, fontWeight: 700, color: '#1e40af' }}>TOTAL</span>
            <span style={{ fontSize: 22, fontWeight: 700, color: '#1e40af' }}>{formatMontant(v.montantTotal)}</span>
          </div>

          {/* Paiement */}
          <div style={{ marginTop: 8, fontSize: 13 }}>
            {v.typePaiement === 'credit' ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                  <span>✅ Payé</span>
                  <strong style={{ color: '#059669' }}>{formatMontant(v.montantPaye)}</strong>
                </div>
                {reste > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                    <span>❌ Reste à payer</span>
                    <strong style={{ color: '#dc2626' }}>{formatMontant(reste)}</strong>
                  </div>
                )}
              </>
            ) : (
              <div style={{ textAlign: 'center', color: '#059669', fontWeight: 600, padding: '4px 0' }}>
                ✅ Payé comptant
              </div>
            )}
          </div>
        </div>

        {msg && (
          <div style={{
            background: msg.startsWith('✅') ? '#f0fdf4' : '#fef2f2',
            border: `1px solid ${msg.startsWith('✅') ? '#86efac' : '#fca5a5'}`,
            borderRadius: 10, padding: 10, textAlign: 'center',
            color: msg.startsWith('✅') ? '#047857' : '#dc2626',
            fontSize: 14, margin: '0 0 10px',
          }}>{msg}</div>
        )}

        {/* Bouton WhatsApp */}
        {v.statut !== 'annule' && (
          <button onClick={() => envoyerWhatsApp(v, lignesDetail)} style={{
            background: '#25d366', color: '#fff', padding: '12px 0',
            fontSize: 15, fontWeight: 700, borderRadius: 10, width: '100%',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            border: 'none', margin: '0 0 8px',
          }}>📱 Envoyer la facture par WhatsApp</button>
        )}

        {/* Bouton modifier le paiement */}
        {v.statut !== 'annule' && (
          <>
            <button onClick={() => { setModifPaiement(!modifPaiement); setNouveauMontant(String(v.montantPaye || 0)); setMsg(''); }} style={{
              background: '#f59e0b', color: '#fff', padding: '12px 0',
              fontSize: 14, fontWeight: 700, borderRadius: 10, width: '100%',
              border: 'none', margin: '0 0 8px',
            }}>🔧 Modifier le paiement</button>

            {modifPaiement && (
              <div style={{
                background: '#fff', borderRadius: 12, padding: 14, margin: '0 0 8px',
                boxShadow: '0 2px 8px rgba(0,0,0,.1)', border: '1px solid #f59e0b',
              }}>
                <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 8 }}>
                  Total vente : <strong>{formatMontant(v.montantTotal)}</strong>
                </div>
                <div style={{ fontSize: 13, marginBottom: 8 }}>Nouveau montant payé :</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input type="number" inputMode="numeric" value={nouveauMontant}
                    onChange={e => setNouveauMontant(e.target.value)}
                    placeholder="Montant payé"
                    style={{ flex: 1, margin: 0, fontSize: 16, padding: '10px 12px', borderRadius: 8 }} />
                  <button onClick={() => corrigerMontant(v)} style={{
                    width: 'auto', margin: 0, padding: '10px 20px', background: '#059669', color: '#fff',
                    borderRadius: 8, fontSize: 14, fontWeight: 700, border: 'none',
                  }}>OK</button>
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                  <button onClick={() => setNouveauMontant(String(v.montantTotal))} style={{
                    flex: 1, margin: 0, padding: '8px 0', background: '#dbeafe', color: '#1e40af',
                    borderRadius: 8, fontSize: 12, fontWeight: 600, border: 'none',
                  }}>💯 Tout payé</button>
                  <button onClick={() => setNouveauMontant('0')} style={{
                    flex: 1, margin: 0, padding: '8px 0', background: '#fef2f2', color: '#dc2626',
                    borderRadius: 8, fontSize: 12, fontWeight: 600, border: 'none',
                  }}>0️⃣ Rien payé</button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Bouton annuler la vente */}
        {v.statut !== 'annule' && (
          <button onClick={() => confirmerAnnulation(v)} style={{
            background: '#dc2626', color: '#fff', padding: '12px 0',
            fontSize: 14, fontWeight: 700, borderRadius: 10, width: '100%',
            border: 'none',
          }}>❌ Annuler cette vente (retour / erreur)</button>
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
