import { useEffect, useState } from 'react';
import { lireClients, ajouterClient, modifierClient, lireVentes, lireLignesVente, enregistrerPaiement, corrigerPaiementVente } from '../db/repository.js';
const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const dateFr = (iso) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Bamako', dateStyle: 'short', timeStyle: 'short' });

export default function Clients({ onRetour }) {
  const [clients, setClients] = useState([]);
  const [dettes, setDettes] = useState({});
  const [vue, setVue] = useState('liste');
  const [selection, setSelection] = useState(null);
  const [rech, setRech] = useState('');

  // Formulaire
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [message, setMessage] = useState('');

  // Ventes du client
  const [ventesClient, setVentesClient] = useState([]);
  const [lignesParVente, setLignesParVente] = useState({});

  // Paiement
  const [montantPaiement, setMontantPaiement] = useState('');
  const [venteSelectionnee, setVenteSelectionnee] = useState(null);

  // Correction
  const [correctionPopup, setCorrectionPopup] = useState(null);

  async function charger() {
    const [cls, ventes] = await Promise.all([lireClients(), lireVentes()]);
    setClients(cls.sort((a, b) => a.nom.localeCompare(b.nom)));

    const d = {};
    for (const v of ventes) {
      if (v.statut === 'actif' && v.clientId && v.montantPaye < v.montantTotal) {
        d[v.clientId] = (d[v.clientId] || 0) + (v.montantTotal - v.montantPaye);
      }
    }
    setDettes(d);
  }

  useEffect(() => { charger(); }, []);

  function nouveau() {
    setSelection(null);
    setNom(''); setTelephone(''); setMessage('');
    setVue('form');
  }

  function preparer(c) {
    setSelection(c);
    setNom(c.nom);
    setTelephone(c.telephone || '');
    setMessage('');
    setVue('form');
  }

  async function voirClient(c) {
    setSelection(c);
    const ventes = await lireVentes();
    const ventesC = ventes
      .filter(v => v.clientId === c.id)
      .sort((a, b) => b.dateHeure.localeCompare(a.dateHeure));
    setVentesClient(ventesC);

    // Charger les lignes de chaque vente
    const lignes = {};
    for (const v of ventesC) {
      lignes[v.id] = await lireLignesVente(v.id);
    }
    setLignesParVente(lignes);

    setMontantPaiement('');
    setVenteSelectionnee(null);
    setMessage('');
    setVue('fiche');
  }

  async function sauver(e) {
    e.preventDefault();
    if (!nom.trim()) return setMessage('Le nom est obligatoire.');
    try {
      if (selection) {
        await modifierClient(selection.id, { nom: nom.trim(), telephone: telephone.trim() });
      } else {
        await ajouterClient({ nom: nom.trim(), telephone: telephone.trim() });
      }
      await charger();
      setVue('liste');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function payerDette(vente) {
    const montant = parseInt(montantPaiement);
    if (!montant || montant <= 0) return setMessage('Entrez un montant valide.');
    const reste = vente.montantTotal - vente.montantPaye;
    if (montant > reste) return setMessage(`Le reste à payer est ${formatMontant(reste)}.`);

    await enregistrerPaiement({
      venteId: vente.id,
      clientId: selection.id,
      montant,
      motif: 'Paiement de dette',
    });

    setMontantPaiement('');
    setVenteSelectionnee(null);
    setMessage('✅ Paiement enregistré !');
    await voirClient(selection);
    await charger();
  }

  async function corrigerVente(vente, action) {
    // action: 'non_paye' = marquer comme non payé (erreur d'enregistrement)
    // action: 'paye' = marquer comme payé
    if (action === 'non_paye') {
      if (!window.confirm(`Marquer cette vente de ${formatMontant(vente.montantTotal)} comme NON PAYÉE ?\n\nLe client aura une dette de ${formatMontant(vente.montantTotal)}.`)) return;
      await corrigerPaiementVente(vente.id, 0, 'Correction : vente enregistrée payée par erreur');
    } else if (action === 'paye') {
      if (!window.confirm(`Marquer cette vente de ${formatMontant(vente.montantTotal)} comme PAYÉE ?`)) return;
      await corrigerPaiementVente(vente.id, vente.montantTotal, 'Correction : vente marquée comme payée');
    }
    setCorrectionPopup(null);
    setMessage('✅ Correction enregistrée !');
    await voirClient(selection);
    await charger();
  }

  function genererFactureTexte(v, lgns) {
    const dt = new Date(v.dateHeure);
    const dateTxt = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const heureTxt = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const reste = v.montantTotal - v.montantPaye;
    let txt = `🧾 *FACTURE*\n━━━━━━━━━━━━━━━━\n📅 Date : ${dateTxt} à ${heureTxt}\n👤 Client : ${v.clientNom || 'Comptant'}\n━━━━━━━━━━━━━━━━\n\n📦 *Articles :*\n`;
    for (const l of lgns) {
      txt += `  • ${l.nomProduit}\n    ${l.quantite} × ${formatMontant(l.prixUnitaire || l.sousTotal / l.quantite)} = ${formatMontant(l.sousTotal)}\n`;
    }
    txt += `\n━━━━━━━━━━━━━━━━\n💰 *TOTAL : ${formatMontant(v.montantTotal)}*\n`;
    if (v.typePaiement === 'credit') {
      txt += `✅ Payé : ${formatMontant(v.montantPaye)}\n`;
      if (reste > 0) txt += `❌ Reste à payer : ${formatMontant(reste)}\n`;
    } else {
      txt += `✅ Payé comptant\n`;
    }
    txt += `━━━━━━━━━━━━━━━━\nMerci pour votre achat ! 🙏`;
    return txt;
  }

  function envoyerWhatsApp(v, lgns) {
    const texte = genererFactureTexte(v, lgns);
    window.open(`https://wa.me/?text=${encodeURIComponent(texte)}`, '_blank');
  }

  const liste = clients.filter(c => !rech || c.nom.toLowerCase().includes(rech.toLowerCase()) || (c.telephone || '').includes(rech));

  // === VUE FICHE CLIENT ===
  if (vue === 'fiche') {
    const ventesActives = ventesClient.filter(v => v.statut !== 'annule');
    const ventesAnnulees = ventesClient.filter(v => v.statut === 'annule');
    const totalDette = ventesActives.reduce((s, v) => s + Math.max(0, v.montantTotal - v.montantPaye), 0);
    const ventesNonPayees = ventesActives.filter(v => v.montantPaye < v.montantTotal);
    const ventesPayees = ventesActives.filter(v => v.montantPaye >= v.montantTotal);

    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => { setVue('liste'); setMessage(''); }}>← Retour</button>
          <h1>{selection.nom}</h1>
        </div>

        {/* Infos client */}
        <div style={{
          background: '#fff', borderRadius: 16, padding: 16, margin: '0 0 12px',
          boxShadow: '0 1px 4px rgba(0,0,0,.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{selection.nom}</div>
            {selection.telephone && <div style={{ fontSize: 13, color: '#6b7280' }}>📱 {selection.telephone}</div>}
          </div>
          <button onClick={() => preparer(selection)} style={{
            width: 'auto', margin: 0, padding: '6px 14px', fontSize: 12,
            background: '#dbeafe', color: '#1e40af', borderRadius: 8,
          }}>✏️ Modifier</button>}
        </div>

        {/* Résumé dettes */}
        {totalDette > 0 && (
          <div style={{
            background: '#fef2f2', borderRadius: 12, padding: 14, margin: '0 0 12px',
            textAlign: 'center', border: '1px solid #fca5a5',
          }}>
            <div style={{ fontSize: 12, color: '#dc2626', fontWeight: 600 }}>💰 DETTE TOTALE</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: '#dc2626' }}>{formatMontant(totalDette)}</div>
          </div>
        )}

        {message && <div style={{
          background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 10,
          padding: 10, textAlign: 'center', color: '#047857', fontSize: 14, margin: '0 0 10px',
        }}>{message}</div>}

        {/* Ventes non payées / partielles */}
        {ventesNonPayees.length > 0 && (
          <>
            <h3 style={{ fontSize: 15, color: '#dc2626', margin: '10px 0 6px' }}>⚠️ Ventes non payées ({ventesNonPayees.length})</h3>
            {ventesNonPayees.map(v => {
              const reste = v.montantTotal - v.montantPaye;
              const lgns = lignesParVente[v.id] || [];
              return (
                <div key={v.id} style={{
                  background: '#fff', borderRadius: 14, padding: 14, margin: '0 0 10px',
                  boxShadow: '0 1px 4px rgba(0,0,0,.08)', borderLeft: '4px solid #dc2626',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, color: '#6b7280' }}>{dateFr(v.dateHeure)}</span>
                    <span style={{
                      fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 8,
                      background: '#fef2f2', color: '#dc2626',
                    }}>NON PAYÉ</span>
                  </div>

                  {/* Produits achetés */}
                  {lgns.map(l => (
                    <div key={l.id} style={{ fontSize: 13, color: '#374151', padding: '2px 0' }}>
                      {l.nomProduit} × {l.quantite} = {formatMontant(l.sousTotal)}
                    </div>
                  ))}

                  <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 6, marginTop: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                      <span>Total : <strong>{formatMontant(v.montantTotal)}</strong></span>
                      <span style={{ color: '#dc2626', fontWeight: 700 }}>Reste : {formatMontant(reste)}</span>
                    </div>
                    {v.montantPaye > 0 && (
                      <div style={{ fontSize: 12, color: '#059669' }}>Déjà payé : {formatMontant(v.montantPaye)}</div>
                    )}
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                    <button onClick={() => { setVenteSelectionnee(v); setMontantPaiement(''); }} style={{
                      flex: 1, background: '#059669', color: '#fff', padding: '10px 0',
                      fontSize: 13, fontWeight: 700, borderRadius: 10, margin: 0,
                    }}>💵 Payer</button>
                    <button onClick={() => setCorrectionPopup(v)} style={{
                      flex: 1, background: '#f59e0b', color: '#fff', padding: '10px 0',
                      fontSize: 13, fontWeight: 700, borderRadius: 10, margin: 0,
                    }}>🔧 Corriger</button>
                  </div>
                  <button onClick={() => envoyerWhatsApp(v, lgns)} style={{
                    marginTop: 6, background: '#25d366', color: '#fff', padding: '8px 0',
                    fontSize: 12, fontWeight: 700, borderRadius: 8, width: '100%', border: 'none',
                  }}>📱 Facture WhatsApp</button>

                  {/* Input paiement inline */}
                  {venteSelectionnee?.id === v.id && (
                    <div style={{ marginTop: 10, display: 'flex', gap: 6 }}>
                      <input type="number" inputMode="numeric" value={montantPaiement}
                        onChange={e => setMontantPaiement(e.target.value)}
                        placeholder={`Max ${formatMontant(reste)}`}
                        style={{ flex: 1, margin: 0 }} />
                      <button onClick={() => payerDette(v)} style={{
                        width: 'auto', margin: 0, padding: '8px 16px', background: '#059669', color: '#fff',
                        borderRadius: 8, fontSize: 13, fontWeight: 700,
                      }}>OK</button>
                      <button onClick={() => setVenteSelectionnee(null)} style={{
                        width: 'auto', margin: 0, padding: '8px 12px', background: '#e5e7eb', color: '#666',
                        borderRadius: 8, fontSize: 13,
                      }}>✕</button>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}

        {/* Ventes payées */}
        {ventesPayees.length > 0 && (
          <>
            <h3 style={{ fontSize: 15, color: '#059669', margin: '14px 0 6px' }}>✅ Ventes payées ({ventesPayees.length})</h3>
            {ventesPayees.map(v => {
              const lgns = lignesParVente[v.id] || [];
              return (
                <div key={v.id} style={{
                  background: '#fff', borderRadius: 14, padding: 14, margin: '0 0 10px',
                  boxShadow: '0 1px 4px rgba(0,0,0,.08)', borderLeft: '4px solid #059669',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, color: '#6b7280' }}>{dateFr(v.dateHeure)}</span>
                    <span style={{
                      fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 8,
                      background: '#f0fdf4', color: '#059669',
                    }}>PAYÉ</span>
                  </div>

                  {lgns.map(l => (
                    <div key={l.id} style={{ fontSize: 13, color: '#374151', padding: '2px 0' }}>
                      {l.nomProduit} × {l.quantite} = {formatMontant(l.sousTotal)}
                    </div>
                  ))}

                  <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 6, marginTop: 6, fontSize: 14 }}>
                    Total : <strong>{formatMontant(v.montantTotal)}</strong>
                  </div>

                  {/* Boutons actions */}
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <button onClick={() => setCorrectionPopup(v)} style={{
                      flex: 1, background: '#f59e0b', color: '#fff', padding: '8px 0',
                      fontSize: 12, fontWeight: 700, borderRadius: 8, margin: 0,
                    }}>🔧 Corriger</button>
                    <button onClick={() => envoyerWhatsApp(v, lgns)} style={{
                      flex: 1, background: '#25d366', color: '#fff', padding: '8px 0',
                      fontSize: 12, fontWeight: 700, borderRadius: 8, margin: 0, border: 'none',
                    }}>📱 WhatsApp</button>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {/* Ventes annulées */}
        {ventesAnnulees.length > 0 && (
          <>
            <h3 style={{ fontSize: 15, color: '#6b7280', margin: '14px 0 6px' }}>🚫 Ventes annulées ({ventesAnnulees.length})</h3>
            {ventesAnnulees.map(v => {
              const lgns = lignesParVente[v.id] || [];
              return (
                <div key={v.id} style={{
                  background: '#f9fafb', borderRadius: 14, padding: 14, margin: '0 0 10px',
                  boxShadow: '0 1px 4px rgba(0,0,0,.05)', borderLeft: '4px solid #9ca3af',
                  opacity: 0.7,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, color: '#9ca3af' }}>{dateFr(v.dateHeure)}</span>
                    <span style={{
                      fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 8,
                      background: '#f3f4f6', color: '#6b7280', textDecoration: 'line-through',
                    }}>ANNULÉE</span>
                  </div>

                  {lgns.map(l => (
                    <div key={l.id} style={{ fontSize: 13, color: '#9ca3af', padding: '2px 0', textDecoration: 'line-through' }}>
                      {l.nomProduit} × {l.quantite} = {formatMontant(l.sousTotal)}
                    </div>
                  ))}

                  <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 6, marginTop: 6, fontSize: 13, color: '#9ca3af' }}>
                    Total : <span style={{ textDecoration: 'line-through' }}>{formatMontant(v.montantTotal)}</span>
                  </div>
                  {v.motifAnnulation && (
                    <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4, fontStyle: 'italic' }}>
                      Motif : {v.motifAnnulation}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}

        {ventesClient.length === 0 && (
          <p style={{ textAlign: 'center', color: '#6b7280', marginTop: 20 }}>Aucune vente pour ce client.</p>
        )}

        {/* Popup correction */}
        {correctionPopup && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
            justifyContent: 'center', zIndex: 1000,
          }} onClick={() => setCorrectionPopup(null)}>
            <div style={{
              background: '#fff', borderRadius: 16, padding: 20, width: '88%',
              maxWidth: 360, boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            }} onClick={e => e.stopPropagation()}>
              <h3 style={{ margin: '0 0 8px', textAlign: 'center', fontSize: 17 }}>🔧 Corriger la vente</h3>
              <p style={{ textAlign: 'center', fontSize: 14, color: '#6b7280', margin: '0 0 4px' }}>
                {dateFr(correctionPopup.dateHeure)}
              </p>
              <p style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, color: '#1e40af', margin: '0 0 16px' }}>
                {formatMontant(correctionPopup.montantTotal)}
              </p>

              <p style={{ fontSize: 13, color: '#6b7280', textAlign: 'center', margin: '0 0 12px' }}>
                Statut actuel : <strong style={{
                  color: correctionPopup.montantPaye >= correctionPopup.montantTotal ? '#059669' : '#dc2626'
                }}>
                  {correctionPopup.montantPaye >= correctionPopup.montantTotal ? 'PAYÉ' : `NON PAYÉ (reste ${formatMontant(correctionPopup.montantTotal - correctionPopup.montantPaye)})`}
                </strong>
              </p>

              {correctionPopup.montantPaye >= correctionPopup.montantTotal ? (
                <button onClick={() => corrigerVente(correctionPopup, 'non_paye')} style={{
                  background: '#dc2626', color: '#fff', fontSize: 15, fontWeight: 700,
                  padding: '12px 0', borderRadius: 10, width: '100%', margin: '0 0 8px',
                }}>❌ Marquer NON PAYÉ</button>
              ) : (
                <button onClick={() => corrigerVente(correctionPopup, 'paye')} style={{
                  background: '#059669', color: '#fff', fontSize: 15, fontWeight: 700,
                  padding: '12px 0', borderRadius: 10, width: '100%', margin: '0 0 8px',
                }}>✅ Marquer PAYÉ</button>
              )}

              <button onClick={() => setCorrectionPopup(null)} style={{
                background: '#f3f4f6', color: '#666', fontSize: 14, padding: '10px 0',
                borderRadius: 10, width: '100%',
              }}>Annuler</button>
            </div>
          </div>
        )}
      </main>
    );
  }

  // === VUE FORMULAIRE ===
  if (vue === 'form') {
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setVue(selection ? 'fiche' : 'liste')}>← Retour</button>
          <h1>{selection ? 'Modifier client' : 'Nouveau client'}</h1>
        </div>
        <form className="bloc-edition" onSubmit={sauver}>
          <label>Nom *<input value={nom} onChange={e => setNom(e.target.value)} placeholder="Nom du client" /></label>
          <label>Téléphone<input type="tel" inputMode="tel" value={telephone} onChange={e => setTelephone(e.target.value)} placeholder="Numéro" /></label>
          {message && <p className="erreur">{message}</p>}
          <button type="submit">{selection ? 'Enregistrer' : 'Ajouter'}</button>
        </form>
      </main>
    );
  }

  // === VUE LISTE ===
  return (
    <main>
      <div className="entete">
        <button className="secondaire petit" onClick={onRetour}>← Accueil</button>
        <h1>Clients ({clients.length})</h1>
      </div>
      <button onClick={nouveau}>+ Ajouter un client</button>
      <div className="bloc-recherche">
        <input value={rech} onChange={e => setRech(e.target.value)} placeholder="🔍 Rechercher un client..." />
      </div>
      {liste.map(c => (
        <div className="carte" key={c.id} style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer',
        }} onClick={() => voirClient(c)}>
          <div style={{ flex: 1 }}>
            <strong>{c.nom}</strong>
            {c.telephone && <span className="info"> · {c.telephone}</span>}
          </div>
          {(dettes[c.id] || 0) > 0 ? (
            <span style={{
              fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 8,
              background: '#fef2f2', color: '#dc2626',
            }}>Dette : {formatMontant(dettes[c.id])}</span>
          ) : (
            <span style={{
              fontSize: 12, padding: '4px 10px', borderRadius: 8,
              background: '#f0fdf4', color: '#059669',
            }}>OK ✓</span>
          )}
        </div>
      ))}
      {liste.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun client.</p>}
    </main>
  );
}
