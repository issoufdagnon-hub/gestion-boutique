import { useEffect, useState } from 'react';
import { estStockBas } from '../stock.js';
import { lireProduits, lireClients, ajouterClient, enregistrerVente } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

export default function NouvelleVente({ onRetour }) {
  const [produits, setProduits] = useState([]);
  const [clients, setClients] = useState([]);
  const [panier, setPanier] = useState([]);
  const [rech, setRech] = useState('');
  const [etape, setEtape] = useState('produits'); // produits → paiement

  // Paiement
  const [typePaiement, setTypePaiement] = useState('comptant');
  const [clientId, setClientId] = useState('');
  const [clientNom, setClientNom] = useState('');
  const [nouveauClient, setNouveauClient] = useState('');
  const [nouveauTelephone, setNouveauTelephone] = useState('');
  const [montantPaye, setMontantPaye] = useState('');
  const [message, setMessage] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [rechClient, setRechClient] = useState('');
  const [clientOuvert, setClientOuvert] = useState(false);

  useEffect(() => {
    (async () => {
      const [p, c] = await Promise.all([lireProduits(), lireClients()]);
      setProduits(p.filter(x => x.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom)));
      setClients(c.sort((a, b) => a.nom.localeCompare(b.nom)));
    })();
  }, []);

  // Popup choix gros/détail
  const [choixProduit, setChoixProduit] = useState(null);

  function ajouter(produit) {
    // Si le produit a un prix au détail et l'unité n'est pas "Unité", proposer le choix
    if (produit.prixDetail > 0 && produit.unite !== 'Unité') {
      setChoixProduit(produit);
      return;
    }
    ajouterAuPanier(produit, 'gros');
  }

  function ajouterAuPanier(produit, typeVente) {
    // typeVente: 'gros' ou 'detail'
    const estDetail = typeVente === 'detail';
    const cleId = estDetail ? `${produit.id}_detail` : produit.id;
    const prix = estDetail ? produit.prixDetail : produit.prixVente;
    const nomAffiche = estDetail ? `${produit.nom} (${produit.uniteDetail || 'détail'})` : produit.nom;

    const existe = panier.find(l => l.produitId === cleId);
    if (existe) {
      // Pour le détail, le stock max dépend de qteParGros
      const stockMax = estDetail ? (produit.stock * (produit.qteParGros || 1)) : produit.stock;
      if (existe.quantite >= stockMax) return setMessage(`Stock insuffisant pour ${produit.nom}.`);
      setPanier(panier.map(l => l.produitId === cleId ? { ...l, quantite: l.quantite + 1 } : l));
    } else {
      if (produit.stock < 1) return setMessage(`${produit.nom} est en rupture de stock.`);
      const stockMax = estDetail ? (produit.stock * (produit.qteParGros || 1)) : produit.stock;
      setPanier([...panier, {
        produitId: cleId,
        produitIdReel: produit.id,
        nomProduit: nomAffiche,
        quantite: 1,
        prixUnitaire: prix,
        prixAchat: estDetail ? Math.round((produit.prixAchat || 0) / (produit.qteParGros || 1)) : (produit.prixAchat || 0),
        stockDispo: stockMax,
        typeVente,
        qteParGros: produit.qteParGros || 1,
      }]);
    }
    setMessage('');
    setChoixProduit(null);
  }

  function modifierQuantite(produitId, delta) {
    setPanier(panier.map(l => {
      if (l.produitId !== produitId) return l;
      const nq = l.quantite + delta;
      if (nq <= 0) return null;
      if (nq > l.stockDispo) return l;
      return { ...l, quantite: nq };
    }).filter(Boolean));
  }

  function retirer(produitId) {
    setPanier(panier.filter(l => l.produitId !== produitId));
  }

  const total = panier.reduce((s, l) => s + l.quantite * l.prixUnitaire, 0);

  async function valider(e) {
    e.preventDefault();
    if (panier.length === 0) return setMessage('Le panier est vide.');
    if (enCours) return;
    setEnCours(true);

    let cId = clientId;
    let cNom = '';

    // Gérer le client (nouveau client ou existant)
    if (clientId === '_nouveau') {
      if (!nouveauClient.trim()) { setEnCours(false); return setMessage('Entrez le nom du client.'); }
      const c = await ajouterClient({ nom: nouveauClient.trim(), telephone: nouveauTelephone.trim() });
      cId = c.id;
      cNom = c.nom;
    } else if (clientId) {
      const c = clients.find(x => x.id === clientId);
      cNom = c?.nom || '';
    }

    // En crédit, le client est obligatoire
    if (typePaiement === 'credit' && !cId) {
      setEnCours(false);
      return setMessage('Sélectionnez un client pour le crédit.');
    }

    const paye = typePaiement === 'comptant' ? total : (parseInt(montantPaye) || 0);

    // Préparer les lignes pour l'enregistrement (convertir IDs détail)
    const lignesFinales = panier.map(l => ({
      produitId: l.produitIdReel || l.produitId,
      nomProduit: l.nomProduit,
      quantite: l.quantite,
      prixUnitaire: l.prixUnitaire,
      prixAchat: l.prixAchat || 0,
      typeVente: l.typeVente || 'gros',
      qteParGros: l.qteParGros || 1,
    }));

    try {
      await enregistrerVente({
        clientId: cId || null,
        clientNom: cNom || 'Comptant',
        lignes: lignesFinales,
        montantTotal: total,
        montantPaye: paye,
        typePaiement,
      });
      onRetour('Vente enregistrée !');
    } catch (err) {
      setMessage(err.message);
      setEnCours(false);
    }
  }

  const listeProduits = produits.filter(p => !rech || p.nom.toLowerCase().includes(rech.toLowerCase()));

  if (etape === 'paiement') {
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setEtape('produits')}>← Panier</button>
          <h1>Paiement</h1>
        </div>
        <div className="carte">
          <span className="info">Total à payer</span>
          <div className="gros">{formatMontant(total)}</div>
          <span className="info">{panier.length} article(s)</span>
        </div>

        <form onSubmit={valider}>
          {/* Sélection du client avec recherche */}
          <div className="bloc-edition" style={{ marginBottom: 12 }}>
            <label>👤 Client</label>

            {/* Affichage du client sélectionné ou champ de recherche */}
            {clientId && clientId !== '_nouveau' ? (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px',
                background: '#e0f2fe', borderRadius: 10, marginTop: 4,
              }}>
                <span style={{ flex: 1, fontWeight: 600 }}>👤 {clients.find(c => c.id === clientId)?.nom || 'Client'}</span>
                <button type="button" onClick={() => { setClientId(''); setClientNom(''); setRechClient(''); setClientOuvert(true); }}
                  style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: 8, padding: '4px 10px', fontWeight: 600, fontSize: 13 }}>✕</button>
              </div>
            ) : clientId === '_nouveau' ? (
              <div style={{ marginTop: 4 }}>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px',
                  background: '#fef3c7', borderRadius: 10, marginBottom: 8,
                }}>
                  <span style={{ flex: 1, fontWeight: 600 }}>➕ Nouveau client</span>
                  <button type="button" onClick={() => { setClientId(''); setNouveauClient(''); setNouveauTelephone(''); setRechClient(''); setClientOuvert(true); }}
                    style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: 8, padding: '4px 10px', fontWeight: 600, fontSize: 13 }}>✕</button>
                </div>
                <label>Nom du nouveau client<input value={nouveauClient} onChange={e => setNouveauClient(e.target.value)} placeholder="Nom du client" /></label>
                <label>Téléphone (optionnel)<input type="tel" inputMode="tel" value={nouveauTelephone} onChange={e => setNouveauTelephone(e.target.value)} placeholder="Ex: 70 00 00 00" /></label>
              </div>
            ) : (
              <div style={{ marginTop: 4 }}>
                <input
                  type="text" placeholder="🔍 Rechercher un client…" value={rechClient}
                  onChange={e => { setRechClient(e.target.value); setClientOuvert(true); }}
                  onFocus={() => setClientOuvert(true)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #d1d5db', fontSize: 15 }}
                />
                {clientOuvert && (
                  <div style={{
                    background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10, marginTop: 4,
                    maxHeight: 220, overflowY: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,.12)',
                  }}>
                    {/* Option comptant */}
                    <div onClick={() => { setClientId(''); setClientOuvert(false); setRechClient(''); }}
                      style={{ padding: '10px 12px', borderBottom: '1px solid #f3f4f6', cursor: 'pointer', color: '#6b7280' }}>
                      -- Sans client (comptant) --
                    </div>
                    {/* Option nouveau client EN HAUT */}
                    <div onClick={() => { setClientId('_nouveau'); setClientOuvert(false); setRechClient(''); }}
                      style={{ padding: '10px 12px', cursor: 'pointer', color: '#1e40af', fontWeight: 600, borderBottom: '2px dashed #e5e7eb', background: '#f0f9ff' }}>
                      ➕ Nouveau client
                    </div>
                    {/* Liste filtrée */}
                    {clients
                      .filter(c => !rechClient || c.nom.toLowerCase().includes(rechClient.toLowerCase()))
                      .map(c => (
                        <div key={c.id} onClick={() => { setClientId(c.id); setClientNom(c.nom); setClientOuvert(false); setRechClient(''); }}
                          style={{ padding: '10px 12px', borderBottom: '1px solid #f3f4f6', cursor: 'pointer', fontWeight: 500 }}>
                          {c.nom} {c.telephone ? <span style={{ color: '#9ca3af', fontSize: 13 }}>({c.telephone})</span> : ''}
                        </div>
                      ))
                    }
                    {clients.filter(c => !rechClient || c.nom.toLowerCase().includes(rechClient.toLowerCase())).length === 0 && (
                      <div style={{ padding: '10px 12px', color: '#9ca3af', textAlign: 'center' }}>Aucun client trouvé</div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="onglets">
            <button type="button" className={typePaiement === 'comptant' ? 'actif' : ''} onClick={() => setTypePaiement('comptant')}>💵 Comptant</button>
            <button type="button" className={typePaiement === 'credit' ? 'actif' : ''} onClick={() => setTypePaiement('credit')}>📝 Crédit</button>
          </div>

          {typePaiement === 'credit' && (
            <div className="bloc-edition">
              {!clientId && <p className="erreur">⚠️ Sélectionnez un client pour le crédit.</p>}
              <label>Montant payé maintenant (FCFA)
                <input type="number" inputMode="numeric" value={montantPaye} onChange={e => setMontantPaye(e.target.value)} placeholder="0" />
              </label>
              {montantPaye && <p className="info">Reste à payer : {formatMontant(total - (parseInt(montantPaye) || 0))}</p>}
            </div>
          )}

          {message && <p className="erreur">{message}</p>}
          <button type="submit" disabled={enCours}>{enCours ? 'En cours…' : 'Valider la vente'}</button>
        </form>
      </main>
    );
  }

  return (
    <main>
      <div className="entete">
        <button className="secondaire petit" onClick={() => onRetour()}>← Accueil</button>
        <h1>Nouvelle vente</h1>
      </div>

      {panier.length > 0 && (
        <div className="carte" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span><strong>Panier :</strong> {panier.length} article(s)</span>
            <span className="gros" style={{ fontSize: 18 }}>{formatMontant(total)}</span>
          </div>
          {panier.map(l => (
            <div key={l.produitId} className="ligne" style={{ marginTop: 6 }}>
              <span style={{ flex: 1 }}>{l.nomProduit}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button className="petit secondaire" onClick={() => modifierQuantite(l.produitId, -1)}>−</button>
                <strong>{l.quantite}</strong>
                <button className="petit secondaire" onClick={() => modifierQuantite(l.produitId, 1)}>+</button>
                <button className="petit danger" onClick={() => retirer(l.produitId)}>✕</button>
              </div>
              <span style={{ width: 90, textAlign: 'right' }}>{formatMontant(l.quantite * l.prixUnitaire)}</span>
            </div>
          ))}
          <button onClick={() => { setMessage(''); setEtape('paiement'); }} style={{ marginTop: 8 }}>
            Passer au paiement → {formatMontant(total)}
          </button>
        </div>
      )}

      {message && <p className="erreur">{message}</p>}

      <div className="bloc-recherche">
        <input value={rech} onChange={e => setRech(e.target.value)} placeholder="🔍 Rechercher un produit..." />
      </div>

      {listeProduits.map(p => {
        const u = (p.unite && p.unite !== 'Unité') ? p.unite.toLowerCase() : '';
        return (
          <div className="carte" key={p.id} onClick={() => ajouter(p)} style={{ cursor: 'pointer' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{p.nom}</strong>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#1e40af' }}>{formatMontant(p.prixVente)}{u ? `/${u}` : ''}</div>
                {p.prixDetail > 0 && (
                  <div style={{ fontSize: 12, color: '#92400e' }}>{formatMontant(p.prixDetail)}/{p.uniteDetail || 'détail'}</div>
                )}
              </div>
            </div>
            <span className={`info ${estStockBas(p) ? 'stock-bas' : ''}`}>Stock : {p.stock}{u ? ` ${u}(s)` : ''}</span>
          </div>
        );
      })}
      {listeProduits.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun produit trouvé.</p>}

      {/* Popup choix gros / détail */}
      {choixProduit && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 1000,
        }} onClick={() => setChoixProduit(null)}>
          <div style={{
            background: '#fff', borderRadius: 16, padding: 20, width: '88%',
            maxWidth: 360, boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 4px', textAlign: 'center', fontSize: 17 }}>
              {choixProduit.nom}
            </h3>
            <p style={{ textAlign: 'center', fontSize: 13, color: '#6b7280', margin: '0 0 16px' }}>
              Comment voulez-vous vendre ?
            </p>

            {/* Bouton Gros */}
            <button onClick={() => ajouterAuPanier(choixProduit, 'gros')} style={{
              background: '#1e40af', color: '#fff', padding: '14px 0', fontSize: 15,
              fontWeight: 700, borderRadius: 12, width: '100%', margin: '0 0 10px',
            }}>
              📦 En {choixProduit.unite.toLowerCase()} — {formatMontant(choixProduit.prixVente)}
            </button>

            {/* Bouton Détail */}
            <button onClick={() => ajouterAuPanier(choixProduit, 'detail')} style={{
              background: '#f59e0b', color: '#fff', padding: '14px 0', fontSize: 15,
              fontWeight: 700, borderRadius: 12, width: '100%', margin: '0 0 10px',
            }}>
              🔸 Au détail ({choixProduit.uniteDetail || 'unité'}) — {formatMontant(choixProduit.prixDetail)}
            </button>

            <button onClick={() => setChoixProduit(null)} style={{
              background: '#f3f4f6', color: '#666', padding: '10px 0',
              borderRadius: 10, width: '100%',
            }}>Annuler</button>
          </div>
        </div>
      )}
    </main>
  );
}
