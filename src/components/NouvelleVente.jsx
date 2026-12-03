import { useEffect, useState } from 'react';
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
  const [montantPaye, setMontantPaye] = useState('');
  const [message, setMessage] = useState('');
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    (async () => {
      const [p, c] = await Promise.all([lireProduits(), lireClients()]);
      setProduits(p.filter(x => x.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom)));
      setClients(c.sort((a, b) => a.nom.localeCompare(b.nom)));
    })();
  }, []);

  function ajouter(produit) {
    const existe = panier.find(l => l.produitId === produit.id);
    if (existe) {
      if (existe.quantite >= produit.stock) return setMessage(`Stock insuffisant pour ${produit.nom} (${produit.stock} dispo).`);
      setPanier(panier.map(l => l.produitId === produit.id ? { ...l, quantite: l.quantite + 1 } : l));
    } else {
      if (produit.stock < 1) return setMessage(`${produit.nom} est en rupture de stock.`);
      setPanier([...panier, {
        produitId: produit.id,
        nomProduit: produit.nom,
        quantite: 1,
        prixUnitaire: produit.prixVente,
        prixAchat: produit.prixAchat || 0,
        stockDispo: produit.stock,
      }]);
    }
    setMessage('');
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
    let cNom = clientNom;

    if (typePaiement === 'credit') {
      if (clientId === '_nouveau') {
        if (!nouveauClient.trim()) { setEnCours(false); return setMessage('Entrez le nom du client.'); }
        const c = await ajouterClient({ nom: nouveauClient.trim(), telephone: '' });
        cId = c.id;
        cNom = c.nom;
      } else if (!clientId) {
        setEnCours(false);
        return setMessage('Sélectionnez un client pour le crédit.');
      } else {
        const c = clients.find(x => x.id === clientId);
        cNom = c?.nom || '';
      }
    }

    const paye = typePaiement === 'comptant' ? total : (parseInt(montantPaye) || 0);

    try {
      await enregistrerVente({
        clientId: typePaiement === 'credit' ? cId : null,
        clientNom: typePaiement === 'credit' ? cNom : 'Comptant',
        lignes: panier,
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
          <div className="onglets">
            <button type="button" className={typePaiement === 'comptant' ? 'actif' : ''} onClick={() => setTypePaiement('comptant')}>💵 Comptant</button>
            <button type="button" className={typePaiement === 'credit' ? 'actif' : ''} onClick={() => setTypePaiement('credit')}>📝 Crédit</button>
          </div>

          {typePaiement === 'credit' && (
            <div className="bloc-edition">
              <label>Client *
                <select value={clientId} onChange={e => setClientId(e.target.value)}>
                  <option value="">-- Choisir --</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.nom}</option>)}
                  <option value="_nouveau">+ Nouveau client</option>
                </select>
              </label>
              {clientId === '_nouveau' && (
                <label>Nom du nouveau client<input value={nouveauClient} onChange={e => setNouveauClient(e.target.value)} placeholder="Nom" /></label>
              )}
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

      {listeProduits.map(p => (
        <div className="carte" key={p.id} onClick={() => ajouter(p)} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>{p.nom}</strong>
            <span className="gros" style={{ fontSize: 16 }}>{formatMontant(p.prixVente)}</span>
          </div>
          <span className={`info ${p.stock < 5 ? 'stock-bas' : ''}`}>Stock : {p.stock}</span>
        </div>
      ))}
      {listeProduits.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun produit trouvé.</p>}
    </main>
  );
}
