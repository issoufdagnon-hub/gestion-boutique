// Inventaire.jsx : compter le stock réel, voir les écarts, corriger le stock, garder l'historique.
import { useEffect, useState } from 'react';
import {
  lireProduits, lireInventaireEnCours, commencerInventaire, noterComptage,
  abandonnerInventaire, calculerEcarts, validerInventaire, lireInventaires, calculerValeurStock,
} from '../db/repository.js';

const formatMontant = (n) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
const formatNombre = (n) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n);
const formatDate = (d) => {
  const dt = new Date(d);
  return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    ' à ' + dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};
const uniteCourte = (u) => (u && u !== 'Unité' ? ` ${u.toLowerCase()}` : '');
const signe = (n) => (n > 0 ? `+${formatNombre(n)}` : formatNombre(n));
const couleurEcart = (n) => (n < 0 ? '#b91c1c' : n > 0 ? '#047857' : '#6b7280');
const sansAccent = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function lireSaisie(texte) {
  const propre = String(texte).replace(',', '.').trim();
  if (propre === '') return null;
  const n = Number(propre);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

function Resume({ r }) {
  return (
    <>
      <div className="grille">
        <div className="carte">
          <span className="info">Manquant</span>
          <div className="gros neg" style={{ fontSize: 20 }}>{formatMontant(-r.valeurManquant)}</div>
        </div>
        <div className="carte">
          <span className="info">En trop</span>
          <div className="gros pos" style={{ fontSize: 20 }}>{formatMontant(r.valeurSurplus)}</div>
        </div>
      </div>
      <div className="carte" style={{ textAlign: 'center' }}>
        <span className="info">Résultat : {r.nbComptes} produit(s) compté(s), {r.nbEcarts} écart(s)</span>
        <div className={`gros ${r.valeurNette < 0 ? 'neg' : 'pos'}`} style={{ fontSize: 22 }}>
          {r.valeurNette > 0 ? '+' : ''}{formatMontant(r.valeurNette)}
        </div>
      </div>
    </>
  );
}

function ValeurStock({ v, titre, onDetail }) {
  if (!v || v.nbProduits === 0) return null;
  return (
    <div className="carte">
      <strong>{titre}</strong>
      <div className="grille" style={{ marginTop: 8 }}>
        <div>
          <span className="info" style={{ fontSize: 12 }}>Au prix d’achat</span>
          <div style={{ fontWeight: 700 }}>{formatMontant(v.valeurAchat)}</div>
        </div>
        <div>
          <span className="info" style={{ fontSize: 12 }}>Au prix de vente</span>
          <div style={{ fontWeight: 700 }}>{formatMontant(v.valeurVente)}</div>
        </div>
      </div>
      <div style={{ marginTop: 8, textAlign: 'center' }}>
        <span className="info">Marge attendue si tout est vendu</span>
        <div className={`gros ${v.margeAttendue < 0 ? 'neg' : 'pos'}`} style={{ fontSize: 22 }}>
          {formatMontant(v.margeAttendue)}{v.tauxMarge !== null && <span style={{ fontSize: 14 }}> ({v.tauxMarge} %)</span>}
        </div>
      </div>
      {v.sansPrixAchat.length > 0 && (
        <div className="carte rappel" style={{ margin: '8px 0 0', fontSize: 13 }}>
          ⚠️ {v.sansPrixAchat.length} produit(s) sans prix d’achat, pas comptés dans la marge : {v.sansPrixAchat.slice(0, 5).join(', ')}{v.sansPrixAchat.length > 5 ? '…' : ''}.
          Ajoutez leur prix d’achat dans Produits.
        </div>
      )}
      {onDetail && <button className="secondaire" onClick={onDetail}>Voir par produit</button>}
    </div>
  );
}

function LigneEcart({ l, avecTous }) {
  if (!avecTous && l.ecart === 0) return null;
  return (
    <div className="ligne-inventaire" style={{ borderLeftColor: couleurEcart(l.ecart) }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <strong>{l.nom}</strong>
        <strong style={{ color: couleurEcart(l.ecart) }}>{l.ecart === 0 ? 'Juste' : formatMontant(l.valeur)}</strong>
      </div>
      <div className="info" style={{ fontSize: 13 }}>
        Appli : {formatNombre(l.stockAuComptage)} · Compté : {formatNombre(l.compte)}
        {l.ecart !== 0 && <> · Écart : <span style={{ color: couleurEcart(l.ecart), fontWeight: 700 }}>{signe(l.ecart)}{uniteCourte(l.unite)}</span></>}
        {l.ecart !== 0 && l.prixDeVente && ' *'}
      </div>
    </div>
  );
}

export default function Inventaire({ onRetour }) {
  const [vue, setVue] = useState('accueil'); // accueil | compter | ecarts | detail
  const [produits, setProduits] = useState([]);
  const [brouillon, setBrouillon] = useState(null);
  const [historique, setHistorique] = useState([]);
  const [saisies, setSaisies] = useState({});
  const [rech, setRech] = useState('');
  const [filtre, setFiltre] = useState('tous'); // tous | restants | comptes
  const [confirmer, setConfirmer] = useState(false);
  const [confirmerAbandon, setConfirmerAbandon] = useState(false);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [detail, setDetail] = useState(null);
  const [charge, setCharge] = useState(false);

  async function charger() {
    const [p, b, h] = await Promise.all([lireProduits(), lireInventaireEnCours(), lireInventaires()]);
    setProduits(p.filter((x) => x.actif !== false).sort((a, b2) => a.nom.localeCompare(b2.nom)));
    setBrouillon(b);
    setHistorique(h);
    const s = {};
    for (const [id, c] of Object.entries(b?.comptes || {})) s[id] = formatNombre(c.compte).replace(/\s/g, '');
    setSaisies(s);
    setCharge(true);
  }

  useEffect(() => { charger(); }, []);

  async function demarrer() {
    setMessage('');
    const b = await commencerInventaire();
    setBrouillon(b);
    setVue('compter');
  }

  async function changerSaisie(produitId, texte) {
    setSaisies((s) => ({ ...s, [produitId]: texte }));
    const n = lireSaisie(texte);
    if (Number.isNaN(n)) return;
    const b = await noterComptage(produitId, n);
    setBrouillon({ ...b });
  }

  async function memeChiffre(p) {
    await changerSaisie(p.id, String(p.stock || 0));
  }

  async function valider() {
    if (enCours) return;
    setEnCours(true);
    try {
      const inv = await validerInventaire(note);
      setConfirmer(false);
      setNote('');
      await charger();
      setDetail(inv);
      setMessage('Inventaire validé : le stock de l’appli est corrigé.');
      setVue('detail');
    } catch (err) {
      setMessage(err.message);
    }
    setEnCours(false);
  }

  async function abandonner() {
    await abandonnerInventaire();
    setConfirmerAbandon(false);
    await charger();
    setVue('accueil');
  }

  const comptes = brouillon?.comptes || {};
  const nbComptes = produits.filter((p) => comptes[p.id]).length;

  // === ÉCRAN VALEUR DU STOCK PAR PRODUIT ===
  if (vue === 'valeur') {
    const v = calculerValeurStock(produits);
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setVue('accueil')}>← Retour</button>
          <h1>Valeur du stock</h1>
        </div>
        <ValeurStock v={v} titre={`${v.nbProduits} produit(s) en stock`} />
        <p className="info" style={{ fontSize: 12 }}>Calculé avec le stock de l’appli et le prix de vente en gros. Faites un inventaire pour que le stock soit juste.</p>
        {v.lignes.map((l) => (
          <div key={l.produitId} className="ligne-inventaire" style={{ borderLeftColor: l.marge === null ? '#f59e0b' : l.marge < 0 ? '#b91c1c' : '#047857' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong>{l.nom}</strong>
              <strong style={{ color: l.marge === null ? '#92400e' : couleurEcart(l.marge) }}>
                {l.marge === null ? 'Prix d’achat manquant' : formatMontant(l.marge)}
              </strong>
            </div>
            <div className="info" style={{ fontSize: 13 }}>
              Stock : {formatNombre(l.stock)}{uniteCourte(l.unite)}
              {l.valeurAchat !== null && <> · Achat : {formatMontant(l.valeurAchat)}</>}
              {' '}· Vente : {formatMontant(l.valeurVente)}
              {l.tauxMarge !== null && <> · {l.tauxMarge} %</>}
            </div>
          </div>
        ))}
      </main>
    );
  }

  // === ÉCRAN DÉTAIL D'UN INVENTAIRE PASSÉ ===
  if (vue === 'detail' && detail) {
    const avecEcart = detail.lignes.filter((l) => l.ecart !== 0);
    const justes = detail.lignes.length - avecEcart.length;
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => { setMessage(''); setVue('accueil'); }}>← Retour</button>
          <h1>Inventaire du {formatDate(detail.dateHeure).slice(0, 10)}</h1>
        </div>
        {message && <div className="carte" style={{ textAlign: 'center', background: '#d1fae5' }}>{message}</div>}
        <p className="info">Validé le {formatDate(detail.dateHeure)}{detail.note ? ` — ${detail.note}` : ''}</p>
        <Resume r={detail} />
        <h3>Produits avec écart ({avecEcart.length})</h3>
        {avecEcart.length === 0 && <p className="info">Aucun écart : tout le stock était juste.</p>}
        {avecEcart.map((l) => <LigneEcart key={l.produitId} l={l} />)}
        {justes > 0 && <p className="info">{justes} autre(s) produit(s) compté(s) sans écart.</p>}
        {detail.lignes.some((l) => l.ecart !== 0 && l.prixDeVente) && (
          <p className="info" style={{ fontSize: 12 }}>* Valeur calculée au prix de vente, car le prix d’achat n’est pas noté.</p>
        )}
        <ValeurStock v={detail.valeurStock} titre="Valeur du stock après cet inventaire" />
      </main>
    );
  }

  // === ÉCRAN ÉCARTS (COMPARER + CORRIGER) ===
  if (vue === 'ecarts') {
    const r = calculerEcarts(brouillon, produits);
    const avecEcart = r.lignes.filter((l) => l.ecart !== 0);
    const nonComptes = produits.length - nbComptes;
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => { setConfirmer(false); setVue('compter'); }}>← Compter</button>
          <h1>Écarts</h1>
        </div>
        {r.nbComptes === 0 ? (
          <p className="info">Aucun produit compté pour l’instant.</p>
        ) : (
          <>
            <Resume r={r} />
            <h3>Produits avec écart ({avecEcart.length})</h3>
            {avecEcart.length === 0 && <p className="info">Aucun écart : le stock de l’appli est juste.</p>}
            {avecEcart.map((l) => <LigneEcart key={l.produitId} l={l} />)}
            {avecEcart.some((l) => l.prixDeVente) && (
              <p className="info" style={{ fontSize: 12 }}>* Valeur calculée au prix de vente, car le prix d’achat n’est pas noté.</p>
            )}
            {nonComptes > 0 && (
              <div className="carte rappel">{nonComptes} produit(s) pas encore compté(s). Leur stock ne changera pas.</div>
            )}

            {!confirmer ? (
              <button onClick={() => setConfirmer(true)}>✅ Valider et corriger le stock</button>
            ) : (
              <div className="bloc-edition">
                <p style={{ marginTop: 0 }}>
                  Le stock de l’appli va devenir la quantité comptée pour {r.nbComptes} produit(s).
                  Les ventes faites depuis le comptage restent prises en compte.
                </p>
                <label>Note (facultatif)
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex : inventaire de fin de mois" />
                </label>
                <button onClick={valider} disabled={enCours}>{enCours ? 'Validation…' : 'Oui, corriger le stock'}</button>
                <button className="secondaire" onClick={() => setConfirmer(false)}>Pas maintenant</button>
              </div>
            )}
          </>
        )}
        {message && <p className="erreur">{message}</p>}
      </main>
    );
  }

  // === ÉCRAN COMPTER ===
  if (vue === 'compter') {
    const q = sansAccent(rech);
    const liste = produits.filter((p) => {
      if (q && !sansAccent(p.nom).includes(q) && !sansAccent(p.categorie).includes(q)) return false;
      if (filtre === 'restants') return !comptes[p.id];
      if (filtre === 'comptes') return !!comptes[p.id];
      return true;
    });
    return (
      <main>
        <div className="entete">
          <button className="secondaire petit" onClick={() => setVue('accueil')}>← Retour</button>
          <h1>Compter le stock</h1>
        </div>
        <div className="carte" style={{ padding: 10 }}>
          <strong>{nbComptes} / {produits.length}</strong> produit(s) compté(s)
          <div className="barre-progression"><div style={{ width: `${produits.length ? (nbComptes / produits.length) * 100 : 0}%` }} /></div>
          <span className="info" style={{ fontSize: 12 }}>Tout est enregistré au fur et à mesure. Vous pouvez quitter et revenir.</span>
        </div>

        <div className="bloc-recherche">
          <input value={rech} onChange={(e) => setRech(e.target.value)} placeholder="🔍 Chercher un produit" />
        </div>
        <div className="choix-boutons">
          {[['tous', 'Tous'], ['restants', 'À compter'], ['comptes', 'Comptés']].map(([cle, texte]) => (
            <button key={cle} type="button" className={filtre === cle ? 'choix-actif' : 'choix'} onClick={() => setFiltre(cle)}>{texte}</button>
          ))}
        </div>

        {produits.length === 0 && <p className="info">Aucun produit. Ajoutez d’abord vos produits.</p>}
        {produits.length > 0 && liste.length === 0 && <p className="info" style={{ textAlign: 'center' }}>Aucun produit ici.</p>}

        {liste.map((p) => {
          const c = comptes[p.id];
          const saisie = saisies[p.id] ?? '';
          const invalide = Number.isNaN(lireSaisie(saisie));
          const ecart = c ? Math.round((c.compte - c.stockAuComptage) * 100) / 100 : null;
          return (
            <div key={p.id} className="ligne-inventaire" style={{ borderLeftColor: c ? couleurEcart(ecart) : '#93c5fd' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong>{p.nom}</strong>
                {c && <span style={{ color: couleurEcart(ecart), fontWeight: 700, whiteSpace: 'nowrap' }}>{ecart === 0 ? '✓ Juste' : signe(ecart)}</span>}
              </div>
              <div className="info" style={{ fontSize: 13 }}>
                Dans l’appli : <strong>{formatNombre(c ? c.stockAuComptage : (p.stock || 0))}</strong>{uniteCourte(p.unite)}
              </div>
              <div className="saisie-inventaire">
                <input
                  type="text" inputMode="decimal" aria-label={`Quantité comptée pour ${p.nom}`}
                  placeholder="Compté" value={saisie}
                  onChange={(e) => changerSaisie(p.id, e.target.value)}
                  style={invalide ? { borderColor: '#b91c1c' } : undefined}
                />
                <button type="button" className="secondaire petit" onClick={() => memeChiffre(p)}>= {formatNombre(p.stock || 0)}</button>
              </div>
              {invalide && <span className="erreur" style={{ fontSize: 12 }}>Chiffre non valable</span>}
            </div>
          );
        })}

        <div className="bas-fixe">
          <button onClick={() => { setMessage(''); setVue('ecarts'); }} disabled={nbComptes === 0}>Voir les écarts ({nbComptes})</button>
        </div>
      </main>
    );
  }

  // === ACCUEIL INVENTAIRE ===
  if (!charge) return <main><p className="info">Chargement…</p></main>;
  return (
    <main>
      <div className="entete">
        <button className="secondaire petit" onClick={() => onRetour()}>← Accueil</button>
        <h1>🧮 Inventaire</h1>
      </div>

      <p className="info">
        Comptez ce qu’il y a vraiment dans la boutique. L’appli montre ce qui manque ou ce qui est en trop,
        puis corrige le stock quand vous validez.
      </p>

      {brouillon ? (
        <div className="carte rappel">
          <strong>Inventaire en cours</strong>
          <div className="info">Commencé le {formatDate(brouillon.debut)} · {nbComptes} / {produits.length} produit(s) compté(s)</div>
          <button onClick={() => setVue('compter')}>Continuer le comptage</button>
          {nbComptes > 0 && <button className="secondaire" onClick={() => setVue('ecarts')}>Voir les écarts</button>}
          {!confirmerAbandon ? (
            <button className="secondaire" onClick={() => setConfirmerAbandon(true)}>Abandonner cet inventaire</button>
          ) : (
            <div style={{ marginTop: 8 }}>
              <p style={{ margin: '4px 0' }}>Effacer ce comptage ? Le stock ne sera pas modifié.</p>
              <button className="danger" onClick={abandonner}>Oui, effacer le comptage</button>
              <button className="secondaire" onClick={() => setConfirmerAbandon(false)}>Non, garder</button>
            </div>
          )}
        </div>
      ) : (
        <button onClick={demarrer} disabled={produits.length === 0}>➕ Nouvel inventaire</button>
      )}
      {produits.length === 0 && <p className="info">Ajoutez d’abord vos produits pour pouvoir faire un inventaire.</p>}

      <ValeurStock v={calculerValeurStock(produits)} titre="💰 Valeur de votre stock aujourd’hui" onDetail={() => setVue('valeur')} />

      <h3>Inventaires passés</h3>
      {historique.length === 0 && <p className="info">Aucun inventaire pour l’instant.</p>}
      {historique.map((inv) => (
        <button key={inv.id} type="button" className="carte carte-bouton" onClick={() => { setMessage(''); setDetail(inv); setVue('detail'); }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <strong>{formatDate(inv.dateHeure)}</strong>
            <strong style={{ color: couleurEcart(inv.valeurNette) }}>{inv.valeurNette > 0 ? '+' : ''}{formatMontant(inv.valeurNette)}</strong>
          </div>
          <div className="info" style={{ fontSize: 13 }}>
            {inv.nbComptes} produit(s) compté(s) · {inv.nbEcarts} écart(s){inv.note ? ` · ${inv.note}` : ''}
          </div>
        </button>
      ))}
    </main>
  );
}
