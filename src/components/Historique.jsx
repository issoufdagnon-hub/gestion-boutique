import { useEffect, useState } from 'react';
import { lireVentes, lireLignesVente, lireApprovisionnements, annulerVente, modifierVente, modifierApprovisionnement, supprimerApprovisionnement } from '../db/repository.js';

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
  const [modeModif, setModeModif] = useState(false);
  const [lignesModif, setLignesModif] = useState([]);
  const [montantPayeModif, setMontantPayeModif] = useState('');
  const [detailAppro, setDetailAppro] = useState(null);
  const [modeModifAppro, setModeModifAppro] = useState(false);
  const [approModif, setApproModif] = useState({ quantite: '', prixAchatUnit: '', fournisseur: '' });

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

  function ouvrirModification(v, lignes) {
    setLignesModif(lignes.map(l => ({ ...l, nouvelleQte: String(l.quantite), nouveauPrix: String(l.prixUnitaire) })));
    setMontantPayeModif(String(v.montantPaye || 0));
    setModeModif(true);
    setMsg('');
  }

  function majLigneModif(index, champ, valeur) {
    setLignesModif(prev => prev.map((l, i) => i === index ? { ...l, [champ]: valeur } : l));
  }

  function totalModif() {
    return lignesModif.reduce((s, l) => {
      const q = parseFloat(l.nouvelleQte) || 0;
      const p = parseFloat(l.nouveauPrix) || 0;
      return s + q * p;
    }, 0);
  }

  async function validerModification(vente) {
    const lignesPourModif = lignesModif.map(l => ({
      id: l.id,
      quantite: parseFloat(l.nouvelleQte) || 0,
      prixUnitaire: parseFloat(l.nouveauPrix) || 0,
    }));
    if (lignesPourModif.some(l => l.quantite <= 0)) return setMsg('❌ Les quantités doivent être supérieures à 0');
    if (lignesPourModif.some(l => l.prixUnitaire <= 0)) return setMsg('❌ Les prix doivent être supérieurs à 0');

    const montantPaye = parseInt(montantPayeModif, 10) || 0;
    const nvTotal = totalModif();
    if (montantPaye > nvTotal) return setMsg('❌ Le montant payé dépasse le nouveau total');

    if (!window.confirm(`Modifier cette vente ?\n\nNouveau total : ${formatMontant(nvTotal)}\nMontant payé : ${formatMontant(montantPaye)}`)) return;

    try {
      const venteMaj = await modifierVente(vente.id, lignesPourModif, montantPaye);
      await charger();
      const lignesMaj = await lireLignesVente(vente.id);
      setLignesDetail(lignesMaj);
      setDetailVente({ ...vente, ...venteMaj });
      setModeModif(false);
      setMsg('✅ Vente modifiée avec succès');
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

  function voirDetailAppro(appro) {
    setDetailAppro(appro);
    setModeModifAppro(false);
    setApproModif({ quantite: String(appro.quantite), prixAchatUnit: String(appro.prixAchatUnit || ''), fournisseur: appro.fournisseur || '' });
    setMsg('');
  }

  function ouvrirModifAppro() {
    setModeModifAppro(true);
    setMsg('');
  }

  async function validerModifAppro(appro) {
    const qte = parseFloat(approModif.quantite) || 0;
    const prix = parseFloat(approModif.prixAchatUnit) || 0;
    if (qte <= 0) return setMsg('❌ La quantité doit être supérieure à 0');
    if (prix < 0) return setMsg('❌ Le prix ne peut pas être négatif');

    const nvTotal = Math.round(qte * prix);
    if (!window.confirm(`Modifier cet approvisionnement ?\n\nQuantité : ${qte}\nPrix unitaire : ${formatMontant(prix)}\nCoût total : ${formatMontant(nvTotal)}`)) return;

    try {
      const maj = await modifierApprovisionnement(appro.id, {
        quantite: qte,
        prixAchatUnit: prix,
        fournisseur: approModif.fournisseur.trim(),
      });
      await charger();
      setDetailAppro(maj);
      setModeModifAppro(false);
      setMsg('✅ Approvisionnement modifié');
    } catch (err) {
      setMsg('❌ ' + err.message);
    }
  }

  async function confirmerSuppressionAppro(appro) {
    if (!window.confirm(`Supprimer cet approvisionnement de ${appro.quantite} ${appro.nomProduit} ?\n\nLe stock sera réduit de ${appro.quantite}.`)) return;
    try {
      await supprimerApprovisionnement(appro.id);
      await charger();
      setDetailAppro(null);
      setMsg('✅ Approvisionnement supprimé');
    } catch (err) {
      setMsg('❌ ' + err.message);
    }
  }

  // === VUE DETAIL APPRO ===
  if (detailAppro) {
    const a = detailAppro;
    const dt = new Date(a.dateHeure);
    const dateTxt = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const heureTxt = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setDetailAppro(null)}>← Historique</button>
          <h1>📦 Approvisionnement</h1>
        </div>

        <div style={{
          background: '#fff', borderRadius: 16, padding: 16, margin: '0 0 12px',
          boxShadow: '0 2px 8px rgba(0,0,0,.1)', border: '2px solid #1e40af',
        }}>
          <div style={{ textAlign: 'center', marginBottom: 12 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#1e40af' }}>📦 Fiche Approvisionnement</div>
            <div style={{ fontSize: 12, color: '#6b7280' }}>📅 {dateTxt} à {heureTxt}</div>
          </div>

          {!modeModifAppro ? (
            <>
              <div style={{ background: '#f0f9ff', borderRadius: 10, padding: 12, marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, color: '#1e40af' }}>Produit</span>
                  <span style={{ fontWeight: 700 }}>{a.nomProduit}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, color: '#1e40af' }}>Quantité</span>
                  <span style={{ fontWeight: 700 }}>{a.quantite}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, color: '#1e40af' }}>Prix unitaire</span>
                  <span style={{ fontWeight: 700 }}>{formatMontant(a.prixAchatUnit || 0)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, color: '#1e40af' }}>Coût total</span>
                  <span style={{ fontWeight: 700, fontSize: 18 }}>{formatMontant(a.coutTotal || 0)}</span>
                </div>
                {a.fournisseur && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 600, color: '#1e40af' }}>Fournisseur</span>
                    <span style={{ fontWeight: 700 }}>{a.fournisseur}</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div style={{ background: '#fffbeb', borderRadius: 10, padding: 12, marginBottom: 10, border: '1px solid #f59e0b' }}>
              <div style={{ fontWeight: 700, color: '#b45309', marginBottom: 10, textAlign: 'center' }}>✏️ Modification</div>
              <div style={{ marginBottom: 8 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: '#6b7280' }}>Produit : {a.nomProduit}</label>
              </div>
              <div style={{ marginBottom: 8 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: '#6b7280' }}>Quantité</label>
                <input type="number" inputMode="decimal" value={approModif.quantite}
                  onChange={e => setApproModif(p => ({ ...p, quantite: e.target.value }))}
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #d1d5db', marginTop: 4 }} />
              </div>
              <div style={{ marginBottom: 8 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: '#6b7280' }}>Prix d'achat unitaire (FCFA)</label>
                <input type="number" inputMode="numeric" value={approModif.prixAchatUnit}
                  onChange={e => setApproModif(p => ({ ...p, prixAchatUnit: e.target.value }))}
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #d1d5db', marginTop: 4 }} />
              </div>
              <div style={{ marginBottom: 8 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: '#6b7280' }}>Fournisseur (optionnel)</label>
                <input type="text" value={approModif.fournisseur}
                  onChange={e => setApproModif(p => ({ ...p, fournisseur: e.target.value }))}
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #d1d5db', marginTop: 4 }} />
              </div>
              <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 16, color: '#1e40af', marginTop: 8 }}>
                Nouveau total : {formatMontant(Math.round((parseFloat(approModif.quantite) || 0) * (parseFloat(approModif.prixAchatUnit) || 0)))}
              </div>
            </div>
          )}
        </div>

        {msg && <p className="info" style={{ textAlign: 'center', fontWeight: 600 }}>{msg}</p>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!modeModifAppro ? (
            <>
              <button onClick={() => ouvrirModifAppro()}
                style={{ flex: 1, padding: '12px 0', borderRadius: 12, background: '#f59e0b', color: '#fff', fontWeight: 700, border: 'none', fontSize: 15 }}>
                ✏️ Modifier
              </button>
              <button onClick={() => confirmerSuppressionAppro(a)}
                style={{ flex: 1, padding: '12px 0', borderRadius: 12, background: '#dc2626', color: '#fff', fontWeight: 700, border: 'none', fontSize: 15 }}>
                🗑️ Supprimer
              </button>
            </>
          ) : (
            <>
              <button onClick={() => validerModifAppro(a)}
                style={{ flex: 1, padding: '12px 0', borderRadius: 12, background: '#16a34a', color: '#fff', fontWeight: 700, border: 'none', fontSize: 15 }}>
                ✅ Valider
              </button>
              <button onClick={() => setModeModifAppro(false)}
                style={{ flex: 1, padding: '12px 0', borderRadius: 12, background: '#6b7280', color: '#fff', fontWeight: 700, border: 'none', fontSize: 15 }}>
                ❌ Annuler
              </button>
            </>
          )}
        </div>
      </main>
    );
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

        {/* Bouton modifier la vente */}
        {v.statut !== 'annule' && !modeModif && (
          <button onClick={() => ouvrirModification(v, lignesDetail)} style={{
            background: '#f59e0b', color: '#fff', padding: '12px 0',
            fontSize: 14, fontWeight: 700, borderRadius: 10, width: '100%',
            border: 'none', margin: '0 0 8px',
          }}>🔧 Modifier cette vente</button>
        )}

        {/* Formulaire de modification */}
        {modeModif && v.statut !== 'annule' && (
          <div style={{
            background: '#fff', borderRadius: 14, padding: 16, margin: '0 0 10px',
            boxShadow: '0 2px 8px rgba(0,0,0,.1)', border: '2px solid #f59e0b',
          }}>
            <h3 style={{ margin: '0 0 12px', textAlign: 'center', fontSize: 16, color: '#f59e0b' }}>🔧 Modifier la vente</h3>

            {lignesModif.map((l, i) => (
              <div key={l.id} style={{
                background: '#fffbeb', borderRadius: 10, padding: 12, margin: '0 0 10px',
                border: '1px solid #fde68a',
              }}>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>{l.nomProduit}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 2 }}>Quantité</div>
                    <input type="number" inputMode="numeric" value={l.nouvelleQte}
                      onChange={e => majLigneModif(i, 'nouvelleQte', e.target.value)}
                      style={{ width: '100%', margin: 0, padding: '8px', fontSize: 15, borderRadius: 8, textAlign: 'center' }} />
                  </div>
                  <div style={{ fontSize: 18, color: '#9ca3af', paddingTop: 16 }}>×</div>
                  <div style={{ flex: 1.5 }}>
                    <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 2 }}>Prix unitaire</div>
                    <input type="number" inputMode="numeric" value={l.nouveauPrix}
                      onChange={e => majLigneModif(i, 'nouveauPrix', e.target.value)}
                      style={{ width: '100%', margin: 0, padding: '8px', fontSize: 15, borderRadius: 8, textAlign: 'right' }} />
                  </div>
                  <div style={{ paddingTop: 16, minWidth: 80, textAlign: 'right' }}>
                    <strong style={{ fontSize: 13 }}>{formatMontant((parseFloat(l.nouvelleQte) || 0) * (parseFloat(l.nouveauPrix) || 0))}</strong>
                  </div>
                </div>
              </div>
            ))}

            {/* Nouveau total */}
            <div style={{
              borderTop: '2px solid #f59e0b', paddingTop: 10, marginTop: 4,
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <span style={{ fontSize: 15, fontWeight: 700 }}>Nouveau total</span>
              <span style={{ fontSize: 20, fontWeight: 700, color: '#f59e0b' }}>{formatMontant(totalModif())}</span>
            </div>

            {/* Montant payé */}
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 13, marginBottom: 4 }}>Montant payé :</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input type="number" inputMode="numeric" value={montantPayeModif}
                  onChange={e => setMontantPayeModif(e.target.value)}
                  style={{ flex: 1, margin: 0, padding: '10px', fontSize: 15, borderRadius: 8 }} />
                <button onClick={() => setMontantPayeModif(String(totalModif()))} style={{
                  width: 'auto', margin: 0, padding: '8px 12px', background: '#dbeafe', color: '#1e40af',
                  borderRadius: 8, fontSize: 12, fontWeight: 600, border: 'none',
                }}>💯 Tout</button>
              </div>
            </div>

            {/* Boutons action */}
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button onClick={() => validerModification(v)} style={{
                flex: 1, background: '#059669', color: '#fff', padding: '12px 0',
                fontSize: 14, fontWeight: 700, borderRadius: 10, border: 'none', margin: 0,
              }}>✅ Valider</button>
              <button onClick={() => setModeModif(false)} style={{
                flex: 1, background: '#e5e7eb', color: '#374151', padding: '12px 0',
                fontSize: 14, fontWeight: 700, borderRadius: 10, border: 'none', margin: 0,
              }}>Annuler</button>
            </div>
          </div>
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
                <div className="ligne-transfert" key={a.id} onClick={() => voirDetailAppro(a)} style={{ cursor: 'pointer' }}>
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
