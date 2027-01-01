import { useEffect, useState } from 'react';
import { lireProduits, ajouterProduit, modifierProduit, ajouterApprovisionnement } from '../db/repository.js';
import { journaliser } from '../db/sauvegarde.js';
import { estStockBas, aUnSeuil, SEUIL_PAR_DEFAUT } from '../stock.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

const CATEGORIES = ['Alimentaire', 'Électronique', 'Quincaillerie', 'Vêtement', 'Divers'];
const UNITES = ['Unité', 'Sac', 'Carton', 'Kilo'];

export default function Produits({ onRetour }) {
  const [produits, setProduits] = useState([]);
  const [vue, setVue] = useState('liste');
  const [edition, setEdition] = useState(null);
  const [rech, setRech] = useState('');
  // Approvisionnement rapide
  const [approProduit, setApproProduit] = useState(null);
  const [approQte, setApproQte] = useState('');
  const [approPrix, setApproPrix] = useState('');
  const [approMsg, setApproMsg] = useState('');

  // Formulaire
  const [nom, setNom] = useState('');
  const [categorie, setCategorie] = useState('');
  const [unite, setUnite] = useState('Unité');
  const [prixAchat, setPrixAchat] = useState('');
  const [prixVente, setPrixVente] = useState('');
  const [stock, setStock] = useState('');
  const [prixDetail, setPrixDetail] = useState('');
  const [uniteDetail, setUniteDetail] = useState('');
  const [qteParGros, setQteParGros] = useState('');
  const [seuilAlerte, setSeuilAlerte] = useState(String(SEUIL_PAR_DEFAUT));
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
    setPrixDetail(String(p.prixDetail || ''));
    setUniteDetail(p.uniteDetail || '');
    setQteParGros(String(p.qteParGros || ''));
    setSeuilAlerte(aUnSeuil(p) ? String(p.seuilAlerte) : String(SEUIL_PAR_DEFAUT));
    setVue('form');
  }

  function nouveau() {
    setEdition(null);
    setNom(''); setCategorie(''); setUnite('Unité'); setPrixAchat(''); setPrixVente(''); setStock('');
    setPrixDetail(''); setUniteDetail(''); setQteParGros('');
    setSeuilAlerte(String(SEUIL_PAR_DEFAUT));
    setMessage('');
    setVue('form');
  }

  async function sauver(e) {
    e.preventDefault();
    if (!nom.trim()) return setMessage('Le nom est obligatoire.');
    const pv = parseInt(prixVente) || 0;
    const pa = parseInt(prixAchat) || 0;
    if (pv <= 0) return setMessage('Le prix de vente est obligatoire.');

    const pd = parseInt(prixDetail) || 0;
    const qpg = parseInt(qteParGros) || 0;
    const ud = uniteDetail.trim();
    const seuilTexte = seuilAlerte.replace(',', '.').trim();
    const seuil = seuilTexte === '' ? SEUIL_PAR_DEFAUT : Number(seuilTexte);
    if (!Number.isFinite(seuil) || seuil < 0) return setMessage("L'alerte de stock faible doit être un nombre (0 ou plus).");

    try {
      const donnees = {
        nom: nom.trim(), categorie: categorie.trim(), unite, prixAchat: pa, prixVente: pv, stock: parseInt(stock) || 0,
        prixDetail: pd, uniteDetail: ud || '', qteParGros: qpg, seuilAlerte: seuil,
      };
      if (edition) {
        await modifierProduit(edition.id, donnees);
        await journaliser({ action: 'MODIFICATION_PRODUIT', entite: 'produit', entiteId: edition.id, avant: { nom: edition.nom }, apres: { nom: nom.trim(), prixVente: pv } });
      } else {
        const p = await ajouterProduit(donnees);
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

  function onAppro(p) {
    setApproProduit(p);
    setApproQte('');
    setApproPrix(String(p.prixAchat || ''));
    setApproMsg('');
  }

  async function validerAppro(e) {
    e.preventDefault();
    const qte = parseInt(approQte) || 0;
    if (qte <= 0) return setApproMsg('La quantité est obligatoire.');
    const prix = parseInt(approPrix) || 0;
    try {
      await ajouterApprovisionnement({
        produitId: approProduit.id,
        nomProduit: approProduit.nom,
        quantite: qte,
        prixAchatUnit: prix,
        fournisseur: '',
      });
      await charger();
      setApproProduit(null);
    } catch (err) {
      setApproMsg(err.message);
    }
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

          {/* Section détail — visible seulement si l'unité n'est pas "Unité" */}
          {unite !== 'Unité' && (
            <div style={{
              background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 12,
              padding: 14, margin: '10px 0',
            }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#92400e', marginBottom: 8 }}>
                📦 Vente au détail <span style={{ fontWeight: 400, fontSize: 12 }}>(optionnel)</span>
              </div>
              <label style={{ fontSize: 13 }}>
                Nombre d'unités par {unite.toLowerCase()}
                <input type="number" inputMode="numeric" value={qteParGros}
                  onChange={e => setQteParGros(e.target.value)}
                  placeholder={`Ex : 12 unités par ${unite.toLowerCase()}`} />
              </label>
              <label style={{ fontSize: 13 }}>
                Nom de l'unité au détail
                <input value={uniteDetail} onChange={e => setUniteDetail(e.target.value)}
                  placeholder="Ex : bouteille, sachet, pièce" />
              </label>
              <label style={{ fontSize: 13 }}>
                Prix de vente au détail (FCFA)
                <input type="number" inputMode="numeric" value={prixDetail}
                  onChange={e => setPrixDetail(e.target.value)}
                  placeholder={`Prix par ${uniteDetail || 'unité'}`} />
              </label>
            </div>
          )}

          <label>Stock initial ({unite.toLowerCase()}s)<input type="number" inputMode="numeric" value={stock} onChange={e => setStock(e.target.value)} placeholder="0" /></label>
          <label>⚠️ Alerte stock faible : prévenir quand il reste ({unite.toLowerCase()}s)
            <input type="text" inputMode="decimal" value={seuilAlerte} onChange={e => setSeuilAlerte(e.target.value)} placeholder={`Ex : ${SEUIL_PAR_DEFAUT}`} />
          </label>
          <p className="info" style={{ marginTop: -6, fontSize: 12 }}>L'alerte s'affiche quand le stock arrive à ce nombre ou moins. Mettez 0 pour être prévenu seulement quand il n'en reste plus.</p>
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
      {liste.map(p => {
        const u = (p.unite && p.unite !== 'Unité') ? p.unite.toLowerCase() : '';
        const benefice = p.prixAchat > 0 ? p.prixVente - p.prixAchat : 0;
        const stockBas = estStockBas(p);
        return (
          <div key={p.id} style={{
            background: '#fff', borderRadius: 16, padding: 16, margin: '10px 0',
            boxShadow: '0 1px 4px rgba(0,0,0,.08)', borderLeft: stockBas ? '4px solid #dc2626' : '4px solid #1e40af',
          }}>
            {/* En-tête : nom + catégorie */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div>
                <strong style={{ fontSize: 17 }}>{p.nom}</strong>
                {p.categorie && <span style={{ fontSize: 12, color: '#6b7280', marginLeft: 6 }}>· {p.categorie}</span>}
              </div>
              <button onClick={() => preparer(p)} style={{
                width: 'auto', margin: 0, padding: '6px 12px', fontSize: 12,
                background: '#dbeafe', color: '#1e40af', borderRadius: 8,
              }}>✏️ Modifier</button>}
            </div>

            {/* Infos prix et stock — format tableau clair */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {/* Prix de vente */}
              <div style={{ background: '#eff6ff', borderRadius: 10, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 2 }}>💰 Prix{u ? ` / ${u}` : ''}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#1e40af' }}>{formatMontant(p.prixVente)}</div>
                {p.prixDetail > 0 && (
                  <div style={{ fontSize: 11, color: '#92400e', marginTop: 4, fontWeight: 600 }}>
                    Détail : {formatMontant(p.prixDetail)}/{p.uniteDetail || 'unité'}
                  </div>
                )}
              </div>

              {/* Stock */}
              <div style={{
                background: stockBas ? '#fef2f2' : '#f0fdf4', borderRadius: 10, padding: 10, textAlign: 'center',
              }}>
                <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 2 }}>📦 Stock{u ? ` (${u}s)` : ''}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: stockBas ? '#dc2626' : '#16a34a' }}>{p.stock}</div>
                {stockBas && <div style={{ fontSize: 10, color: '#dc2626', fontWeight: 600 }}>⚠️ Stock bas !</div>}
              </div>
            </div>

            {/* Prix d'achat + bénéfice (patron seulement) */}
            {p.prixAchat > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 13, color: '#374151' }}>
                <span>Achat : <strong>{formatMontant(p.prixAchat)}</strong>{u ? `/${u}` : ''}</span>
                <span>Bénéfice : <strong style={{ color: benefice > 0 ? '#16a34a' : '#dc2626' }}>{formatMontant(benefice)}</strong>{u ? `/${u}` : ''}</span>
              </div>
            )}

            {/* Bouton Approvisionnement */}
            <button onClick={(e) => { e.stopPropagation(); onAppro(p); }} style={{
              marginTop: 10, background: '#dc2626', color: '#fff', padding: '10px 0',
              fontSize: 14, fontWeight: 700, borderRadius: 10, width: '100%',
            }}>🚛 + Nouvel approvisionnement</button>
          </div>
        );
      })}
      {liste.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun produit. Ajoutez-en un !</p>}

      {/* Popup approvisionnement rapide */}
      {approProduit && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 1000,
        }} onClick={() => setApproProduit(null)}>
          <div style={{
            background: '#fff', borderRadius: 16, padding: 20, width: '88%',
            maxWidth: 360, boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 4px', fontSize: 17, textAlign: 'center' }}>🚛 Approvisionnement</h3>
            <p style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700, textAlign: 'center', color: '#1e40af' }}>{approProduit.nom}</p>

            <form onSubmit={validerAppro}>
              <label style={{ fontSize: 14, color: '#374151' }}>
                Quantité ({(approProduit.unite || 'unité').toLowerCase()}s) *
                <input type="number" inputMode="numeric" value={approQte}
                  onChange={e => setApproQte(e.target.value)} placeholder="Ex : 10"
                  style={{ marginBottom: 10 }} />
              </label>
              <label style={{ fontSize: 14, color: '#dc2626', fontWeight: 600 }}>
                💲 Nouveau prix d'achat / {(approProduit.unite || 'unité').toLowerCase()} (FCFA)
                <input type="number" inputMode="numeric" value={approPrix}
                  onChange={e => setApproPrix(e.target.value)} placeholder="0"
                  style={{ borderColor: '#fca5a5', marginBottom: 6 }} />
                <span style={{ fontSize: 11, color: '#9ca3af', display: 'block', marginBottom: 10 }}>
                  ⚠️ Le prix peut varier — vérifiez le nouveau prix
                </span>
              </label>
              {approMsg && <p className="erreur">{approMsg}</p>}
              <button type="submit" style={{ background: '#dc2626' }}>✅ Confirmer l'approvisionnement</button>
              <button type="button" onClick={() => setApproProduit(null)} style={{
                background: '#f3f4f6', color: '#666', marginTop: 6,
              }}>Annuler</button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
