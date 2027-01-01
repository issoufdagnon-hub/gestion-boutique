import { useEffect, useState } from 'react';
import { lireProduits, ajouterApprovisionnement } from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

export default function Approvisionnement({ onRetour }) {
  const [produits, setProduits] = useState([]);
  const [produitId, setProduitId] = useState('');
  const [quantite, setQuantite] = useState('');
  const [prixAchat, setPrixAchat] = useState('');
  const [fournisseur, setFournisseur] = useState('');
  const [message, setMessage] = useState('');
  const [succes, setSucces] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [historique, setHistorique] = useState([]);

  useEffect(() => {
    (async () => {
      const p = await lireProduits();
      setProduits(p.filter(x => x.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom)));
    })();
  }, []);

  const produitChoisi = produits.find(p => p.id === produitId);

  async function valider(e) {
    e.preventDefault();
    if (!produitId) return setMessage('Sélectionnez un produit.');
    const qty = parseInt(quantite);
    if (!qty || qty <= 0) return setMessage('Quantité invalide.');
    if (enCours) return;
    setEnCours(true);
    setMessage('');

    try {
      await ajouterApprovisionnement({
        produitId,
        nomProduit: produitChoisi?.nom || '',
        quantite: qty,
        prixAchatUnit: parseInt(prixAchat) || 0,
        fournisseur: fournisseur.trim(),
      });
      setHistorique([{
        nom: produitChoisi?.nom,
        quantite: qty,
        prixAchat: parseInt(prixAchat) || 0,
        heure: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      }, ...historique]);
      setSucces(true);
      setMessage(`+${qty} ${produitChoisi?.nom} ajouté(s) au stock.`);
      setProduitId('');
      setQuantite('');
      setPrixAchat('');
      setFournisseur('');
      // Rafraîchir les produits
      const p = await lireProduits();
      setProduits(p.filter(x => x.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom)));
    } catch (err) {
      setMessage(err.message);
      setSucces(false);
    }
    setEnCours(false);
  }

  return (
    <main>
      <div className="entete">
        <button className="secondaire petit" onClick={() => onRetour()}>← Accueil</button>
        <h1>📦 Approvisionnement</h1>
      </div>

      <form onSubmit={valider}>
        <div className="bloc-edition">
          <label>Produit *
            <select value={produitId} onChange={e => { setProduitId(e.target.value); setMessage(''); setSucces(false); }}>
              <option value="">-- Choisir un produit --</option>
              {produits.map(p => (
                <option key={p.id} value={p.id}>{p.nom} (stock : {p.stock})</option>
              ))}
            </select>
          </label>

          {produitChoisi && (
            <div className="carte" style={{ marginBottom: 8 }}>
              <strong>{produitChoisi.nom}</strong>
              <div className="info">
                Stock actuel : <strong>{produitChoisi.stock}</strong>
                {produitChoisi.prixAchat > 0 && <> · Dernier prix d'achat : {formatMontant(produitChoisi.prixAchat)}</>}
              </div>
            </div>
          )}

          <label>Quantité reçue *
            <input type="number" inputMode="numeric" value={quantite} onChange={e => setQuantite(e.target.value)} placeholder="Ex : 50" min="1" />
          </label>

          <label>Prix d'achat unitaire (FCFA)
            <input type="number" inputMode="numeric" value={prixAchat} onChange={e => setPrixAchat(e.target.value)} placeholder="Ex : 500" />
          </label>

          <label>Fournisseur (optionnel)
            <input value={fournisseur} onChange={e => setFournisseur(e.target.value)} placeholder="Nom du fournisseur" />
          </label>
        </div>

        {message && <p className={succes ? 'info' : 'erreur'}>{message}</p>}
        <button type="submit" disabled={enCours}>{enCours ? 'En cours…' : '📦 Enregistrer la réception'}</button>
      </form>

      {historique.length > 0 && (
        <>
          <h2 style={{ marginTop: 20 }}>Ajouts de ce jour</h2>
          {historique.map((h, i) => (
            <div className="ligne" key={i}>
              <span style={{ flex: 1 }}>+{h.quantite} {h.nom}</span>
              {h.prixAchat > 0 && <span className="info">{formatMontant(h.prixAchat)}/u</span>}
              <span className="info">{h.heure}</span>
            </div>
          ))}
        </>
      )}
    </main>
  );
}
