import { useEffect, useState } from 'react';
import { lireProduits, ajouterProduit, modifierProduit } from '../db/repository.js';
import { journaliser } from '../db/sauvegarde.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

const CATEGORIES = ['Alimentaire', 'Électronique', 'Quincaillerie', 'Vêtement', 'Divers'];
const UNITES = ['Unité', 'Sac', 'Carton', 'Kilo'];

export default function Produits({ onRetour }) {
  const [produits, setProduits] = useState([]);
  const [vue, setVue] = useState('liste');
  const [edition, setEdition] = useState(null);
  const [rech, setRech] = useState('');

  // Formulaire
  const [nom, setNom] = useState('');
  const [categorie, setCategorie] = useState('');
  const [unite, setUnite] = useState('Unité');
  const [prixAchat, setPrixAchat] = useState('');
  const [prixVente, setPrixVente] = useState('');
  const [stock, setStock] = useState('');
  const [message, setMessage] = useState('');

  async function charger() {
    const liste = await lireProduits();
    setProduits(liste.filter(p => p.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom)));
  }

  useEffect(() => { charger(); }, []);

  function preparer(p) {
    setEdition(p);
    setNom(p.nom);
    setCategorie(p.categorie || '');
    setUnite(p.unite || 'Unité');
    setPrixAchat(String(p.prixAchat || ''));
    setPrixVente(String(p.prixVente || ''));
    setStock(String(p.stock || ''));
    setVue('form');
  }

  function nouveau() {
    setEdition(null);
    setNom(''); setCategorie(''); setUnite('Unité'); setPrixAchat(''); setPrixVente(''); setStock('');
    setMessage('');
    setVue('form');
  }

  async function sauver(e) {
    e.preventDefault();
    if (!nom.trim()) return setMessage('Le nom est obligatoire.');
    const pv = parseInt(prixVente) || 0;
    const pa = parseInt(prixAchat) || 0;
    if (pv <= 0) return setMessage('Le prix de vente est obligatoire.');

    try {
      if (edition) {
        await modifierProduit(edition.id, { nom: nom.trim(), categorie: categorie.trim(), unite, prixAchat: pa, prixVente: pv, stock: parseInt(stock) || 0 });
        await journaliser({ action: 'MODIFICATION_PRODUIT', entite: 'produit', entiteId: edition.id, avant: { nom: edition.nom }, apres: { nom: nom.trim(), prixVente: pv } });
      } else {
        const p = await ajouterProduit({ nom: nom.trim(), categorie: categorie.trim(), unite, prixAchat: pa, prixVente: pv, stock: parseInt(stock) || 0 });
        await journaliser({ action: 'CREATION_PRODUIT', entite: 'produit', entiteId: p.id, apres: { nom: p.nom, prixVente: pv } });
      }
      await charger();
      setVue('liste');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function supprimer() {
    if (!edition) return;
    if (!window.confirm(`Désactiver "${edition.nom}" ?`)) return;
    await modifierProduit(edition.id, { actif: false });
    await journaliser({ action: 'SUPPRESSION_PRODUIT', entite: 'produit', entiteId: edition.id, apres: { nom: edition.nom } });
    await charger();
    setVue('liste');
  }

  const liste = produits.filter(p => !rech || p.nom.toLowerCase().includes(rech.toLowerCase()) || (p.categorie || '').toLowerCase().includes(rech.toLowerCase()));

  if (vue === 'form') {
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setVue('liste')}>← Retour</button>
          <h1>{edition ? 'Modifier produit' : 'Nouveau produit'}</h1>
        </div>
        <form className="bloc-edition" onSubmit={sauver}>
          <label>Nom du produit *<input value={nom} onChange={e => setNom(e.target.value)} placeholder="Ex : Sucre 1kg" /></label>

          <label>Catégorie</label>
          <div className="choix-boutons">
            {CATEGORIES.map(c => (
              <button type="button" key={c}
                className={categorie === c ? 'choix-actif' : 'choix'}
                onClick={() => setCategorie(categorie === c ? '' : c)}>
                {c}
              </button>
            ))}
          </div>

          <label>Unité de prix</label>
          <div className="choix-boutons">
            {UNITES.map(u => (
              <button type="button" key={u}
                className={unite === u ? 'choix-actif' : 'choix'}
                onClick={() => setUnite(u)}>
                {u}
              </button>
            ))}
          </div>

          <label>Prix d'achat / {unite} (FCFA)<input type="number" inputMode="numeric" value={prixAchat} onChange={e => setPrixAchat(e.target.value)} placeholder="0" /></label>
          <label>Prix de vente / {unite} (FCFA) *<input type="number" inputMode="numeric" value={prixVente} onChange={e => setPrixVente(e.target.value)} placeholder="0" /></label>
          <label>Stock initial ({unite.toLowerCase()}s)<input type="number" inputMode="numeric" value={stock} onChange={e => setStock(e.target.value)} placeholder="0" /></label>
          {message && <p className="erreur">{message}</p>}
          <button type="submit">{edition ? 'Enregistrer' : 'Ajouter'}</button>
          {edition && <button type="button" className="danger" onClick={supprimer} style={{ marginTop: 8 }}>Désactiver ce produit</button>}
        </form>
      </main>
    );
  }

  return (
    <main>
      <div className="entete">
        <button className="secondaire petit" onClick={onRetour}>← Accueil</button>
        <h1>Produits ({produits.length})</h1>
      </div>
      <button onClick={nouveau}>+ Ajouter un produit</button>
      <div className="bloc-recherche">
        <input value={rech} onChange={e => setRech(e.target.value)} placeholder="🔍 Rechercher un produit..." />
      </div>
      {liste.map(p => (
        <div className="carte" key={p.id} onClick={() => preparer(p)} style={{ cursor: 'pointer' }}>
          <strong>{p.nom}</strong>
          {p.categorie && <span className="info"> · {p.categorie}</span>}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span>Vente : <strong>{formatMontant(p.prixVente)}</strong>{p.unite && p.unite !== 'Unité' ? `/${p.unite.toLowerCase()}` : ''}</span>
            <span>Stock : <strong className={p.stock < 5 ? 'neg' : 'pos'}>{p.stock}</strong></span>
          </div>
          {p.prixAchat > 0 && <span className="info">Achat : {formatMontant(p.prixAchat)} · Bénéfice : {formatMontant(p.prixVente - p.prixAchat)}/{(p.unite || 'unité').toLowerCase()}</span>}
        </div>
      ))}
      {liste.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun produit. Ajoutez-en un !</p>}
    </main>
  );
}
