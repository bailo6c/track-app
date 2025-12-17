import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, updateDoc, doc, onSnapshot } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export default function TrackApp() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [activeSection, setActiveSection] = useState('home');
  const [dossiers, setDossiers] = useState([]);
  const [historique, setHistorique] = useState([]);
  const [selectedDossier, setSelectedDossier] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [formData, setFormData] = useState({
    id: '', date: '', chauffeur: '', telephone: '', immatriculation: '',
    valeur: '0', location: '0', fraisGare: '0', fraisRoute: '0',
    fraisNzerekore: '0', fraisCaisse: '0', coupe: '0', details: ''
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    const dossiersRef = collection(db, `users/${user.uid}/dossiers`);
    const historiqueRef = collection(db, `users/${user.uid}/historique`);
    const unsubDossiers = onSnapshot(dossiersRef, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ docId: doc.id, ...doc.data() }));
      setDossiers(data);
    });
    const unsubHistorique = onSnapshot(historiqueRef, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ docId: doc.id, ...doc.data() }));
      setHistorique(data);
    });
    return () => {
      unsubDossiers();
      unsubHistorique();
    };
  }, [user]);

  const handleSignup = async () => {
    try {
      setAuthError('');
      await createUserWithEmailAndPassword(auth, email, password);
      alert('Compte cree avec succes !');
    } catch (error) {
      if (error.code === 'auth/email-already-in-use') {
        setAuthError('Cet email est deja utilise');
      } else if (error.code === 'auth/weak-password') {
        setAuthError('Mot de passe trop faible (minimum 6 caracteres)');
      } else {
        setAuthError('Erreur lors de la creation du compte');
      }
    }
  };

  const handleLogin = async () => {
    try {
      setAuthError('');
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      setAuthError('Email ou mot de passe incorrect');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setActiveSection('home');
  };

  const calculateTotals = (data) => {
    const depenses = [
      parseFloat(data.location) || 0,
      parseFloat(data.fraisGare) || 0,
      parseFloat(data.fraisRoute) || 0,
      parseFloat(data.fraisNzerekore) || 0,
      parseFloat(data.fraisCaisse) || 0,
      parseFloat(data.coupe) || 0
    ];
    const totalDepenses = depenses.reduce((a, b) => a + b, 0);
    const valeur = parseFloat(data.valeur) || 0;
    const revenus = valeur - totalDepenses;
    return { totalDepenses, revenus };
  };

  const isIdUnique = (id, year) => {
    return !dossiers.some(d => {
      const dossierYear = new Date(d.date).getFullYear();
      return d.id === id && dossierYear === year && (!editMode || d.docId !== selectedDossier?.docId);
    });
  };

  const handleSubmit = async () => {
    if (!formData.id || !formData.date || !formData.chauffeur || !formData.telephone || !formData.immatriculation) {
      alert('Veuillez remplir tous les champs obligatoires (*)');
      return;
    }
    const year = new Date(formData.date).getFullYear();
    if (!isIdUnique(formData.id, year)) {
      alert(`L'ID ${formData.id} existe deja pour l'annee ${year}`);
      return;
    }
    const { totalDepenses, revenus } = calculateTotals(formData);
    const dossier = {
      ...formData,
      totalDepenses,
      revenus,
      verrouille: false,
      dateCreation: editMode ? selectedDossier.dateCreation : new Date().toISOString()
    };
    try {
      if (editMode) {
        await updateDoc(doc(db, `users/${user.uid}/dossiers`, selectedDossier.docId), dossier);
        alert('Dossier mis a jour !');
      } else {
        await addDoc(collection(db, `users/${user.uid}/dossiers`), dossier);
        alert('Dossier enregistre !');
      }
      resetForm();
      setActiveSection('resume');
    } catch (error) {
      console.error(error);
      alert('Erreur lors de l\'enregistrement');
    }
  };

  const resetForm = () => {
    setFormData({
      id: '', date: '', chauffeur: '', telephone: '', immatriculation: '',
      valeur: '0', location: '0', fraisGare: '0', fraisRoute: '0',
      fraisNzerekore: '0', fraisCaisse: '0', coupe: '0', details: ''
    });
    setEditMode(false);
    setSelectedDossier(null);
  };

  const getCaisseInfo = () => {
    const dossiersNonVerrouilles = dossiers.filter(d => !d.verrouille);
    const total = dossiersNonVerrouilles.reduce((sum, d) => sum + d.revenus, 0);
    const count = dossiersNonVerrouilles.length;
    const dossiersInSerie = count % 50 === 0 && count > 0 ? 50 : count % 50;
    const displayCount = `${dossiersInSerie}/50`;
    const canVider = count >= 50 && dossiersInSerie === 50;
    return { total, count, displayCount, canVider };
  };

  const viderCaisse = async () => {
    const dossiersNonVerrouilles = dossiers.filter(d => !d.verrouille)
      .sort((a, b) => new Date(a.dateCreation) - new Date(b.dateCreation));
    const dossiersAVider = dossiersNonVerrouilles.slice(0, 50);
    if (dossiersAVider.length !== 50) {
      alert('Erreur: Il faut exactement 50 dossiers pour vider la caisse');
      return;
    }
    const montantTotal = dossiersAVider.reduce((sum, d) => sum + d.revenus, 0);
    const premierID = dossiersAVider[0].id;
    const dernierID = dossiersAVider[dossiersAVider.length - 1].id;
    const vidage = {
      date: new Date().toISOString(),
      plage: `${premierID} → ${dernierID}`,
      montant: montantTotal,
      nbDossiers: 50,
      dossiers: dossiersAVider.map(d => ({ id: d.id, date: d.date }))
    };
    try {
      await addDoc(collection(db, `users/${user.uid}/historique`), vidage);
      for (const d of dossiersAVider) {
        await updateDoc(doc(db, `users/${user.uid}/dossiers`, d.docId), { verrouille: true });
      }
      alert(`Caisse videe avec succes!\nMontant: ${montantTotal.toLocaleString()} GNF`);
    } catch (error) {
      console.error(error);
      alert('Erreur lors du vidage de la caisse');
    }
  };

  const editDossier = (dossier) => {
    if (dossier.verrouille) {
      alert('Ce dossier est verrouille et ne peut pas etre modifie');
      return;
    }
    setFormData(dossier);
    setSelectedDossier(dossier);
    setEditMode(true);
    setActiveSection('nouveau');
  };

  const viewDossier = (dossier) => {
    setSelectedDossier(dossier);
    setActiveSection('detail');
  };

  const formatCurrency = (amount) => {
    return `${amount.toLocaleString('fr-FR')} GNF`;
  };

  const styles = {
    container: { minHeight: '100vh', background: 'linear-gradient(to bottom right, #EFF6FF, #E0E7FF)' },
    card: { background: 'white', borderRadius: '16px', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)', padding: '32px' },
    button: { padding: '12px 24px', borderRadius: '8px', fontWeight: '600', border: 'none', cursor: 'pointer', fontSize: '16px' },
    buttonPrimary: { background: '#2563EB', color: 'white' },
    buttonSecondary: { background: '#F3F4F6', color: '#1F2937' },
    input: { width: '100%', padding: '12px 16px', border: '1px solid #D1D5DB', borderRadius: '8px', fontSize: '16px' },
    label: { display: 'block', fontSize: '14px', fontWeight: '500', color: '#374151', marginBottom: '4px' }
  };

  if (loading) {
    return (
      <div style={{...styles.container, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <div style={{textAlign: 'center'}}>
          <div style={{fontSize: '64px', marginBottom: '16px'}}>🚛</div>
          <p style={{fontSize: '20px', color: '#1F2937'}}>Chargement...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div style={{...styles.container, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'}}>
        <div style={{...styles.card, width: '100%', maxWidth: '400px'}}>
          <div style={{textAlign: 'center', marginBottom: '32px'}}>
            <div style={{fontSize: '64px', marginBottom: '16px'}}>🚛</div>
            <h1 style={{fontSize: '40px', fontWeight: 'bold', color: '#1F2937', marginBottom: '8px'}}>TRACK</h1>
            <p style={{color: '#6B7280', fontSize: '16px'}}>Gestion de transport poids lourds</p>
          </div>
          {authError && (
            <div style={{background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', fontSize: '14px'}}>
              {authError}
            </div>
          )}
          <div style={{display: 'flex', flexDirection: 'column', gap: '16px'}}>
            <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} style={styles.input} />
            <input type="password" placeholder="Mot de passe" value={password} onChange={(e) => setPassword(e.target.value)} style={styles.input} />
            {authMode === 'login' ? (
              <>
                <button onClick={handleLogin} style={{...styles.button, ...styles.buttonPrimary}}>Se connecter</button>
                <p style={{textAlign: 'center', color: '#6B7280', fontSize: '14px'}}>
                  Pas de compte ?{' '}
                  <button onClick={() => setAuthMode('signup')} style={{color: '#2563EB', fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline'}}>
                    Creer un compte
                  </button>
                </p>
              </>
            ) : (
              <>
                <button onClick={handleSignup} style={{...styles.button, background: '#059669', color: 'white'}}>Creer un compte</button>
                <p style={{textAlign: 'center', color: '#6B7280', fontSize: '14px'}}>
                  Deja un compte ?{' '}
                  <button onClick={() => setAuthMode('login')} style={{color: '#2563EB', fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline'}}>
                    Se connecter
                  </button>
                </p>
              </>
            )}
          </div>
          <div style={{marginTop: '32px', paddingTop: '24px', borderTop: '1px solid #E5E7EB', textAlign: 'center', fontSize: '12px', color: '#9CA3AF'}}>
            <p style={{marginBottom: '4px'}}>Version 1.0</p>
            <p style={{fontWeight: '500'}}>Cisse Mamadou Bailo</p>
            <p>+224 621 49 10 20</p>
          </div>
        </div>
      </div>
    );
  }

  const NavBar = () => (
    <div style={{background: 'white', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)'}}>
      <div style={{maxWidth: '1280px', margin: '0 auto', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
          <span style={{fontSize: '20px'}}>👤</span>
          <span style={{fontSize: '14px', color: '#6B7280'}}>{user.email}</span>
        </div>
        <button onClick={handleLogout} style={{display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', color: '#DC2626', background: 'white', border: '1px solid #FEE2E2', borderRadius: '8px', cursor: 'pointer', fontSize: '14px'}}>
          <span>🚪</span> Deconnexion
        </button>
      </div>
    </div>
  );

  if (activeSection === 'home') {
    const menuItems = [
      { id: 'nouveau', icon: '➕', title: 'Ouvrir un dossier', desc: 'Creer un nouveau dossier', color: '#3B82F6' },
      { id: 'resume', icon: '📋', title: 'Resume', desc: `${dossiers.length} dossiers`, color: '#10B981' },
      { id: 'caisse', icon: '💼', title: 'Caisse', desc: 'Gerer les revenus', color: '#8B5CF6' },
      { id: 'apropos', icon: 'ℹ️', title: 'A propos', desc: 'Informations', color: '#F59E0B' }
    ];
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1200px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={{textAlign: 'center', marginBottom: '48px'}}>
            <div style={{fontSize: '64px', marginBottom: '16px'}}>🚛</div>
            <h1 style={{fontSize: '48px', fontWeight: 'bold', color: '#1F2937', marginBottom: '8px'}}>TRACK</h1>
            <p style={{color: '#6B7280', fontSize: '18px'}}>Gestion professionnelle de transport poids lourds</p>
          </div>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px'}}>
            {menuItems.map(item => (
              <button key={item.id} onClick={() => setActiveSection(item.id)} style={{...styles.card, textAlign: 'left', cursor: 'pointer', border: 'none', transition: 'transform 0.2s', padding: '32px'}} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-4px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
                <div style={{fontSize: '48px', marginBottom: '16px'}}>{item.icon}</div>
                <h2 style={{fontSize: '24px', fontWeight: 'bold', color: '#1F2937', marginBottom: '8px'}}>{item.title}</h2>
                <p style={{color: '#6B7280', fontSize: '16px'}}>{item.desc}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === 'nouveau') {
    const { totalDepenses, revenus } = calculateTotals(formData);
    return (
      <div style={styles.container}>
        <NavBar />
        <div style={{maxWidth: '1000px', margin: '0 auto', padding: '32px 16px'}}>
          <div style={styles.card}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px'}}>
              <h1 style={{fontSize: '32px', fontWeight: 'bold', color: '#1F2937'}}>{editMode ? 'Modifier le dossier' : 'Nouveau dossier'}</h1>
              <button onClick={() => { resetForm(); setActiveSection('home'); }} style={{...styles.button, ...styles.buttonSecondary}}>✖ Fermer</button>
            </div>
            <div style={{display: 'flex', flexDirection: 'column', gap: '24px'}}>
              <div style={{background: '#EFF6FF', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>📋 Informations</h2>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px'}}>
                  <div>
                    <label style={styles.label}>ID du dossier *</label>
                    <input type="text" value={formData.id} onChange={(e) => setFormData({...formData, id: e.target.value.toUpperCase()})} style={styles.input} placeholder="A01" disabled={editMode} />
                  </div>
                  <div>
                    <label style={styles.label}>Date du voyage *</label>
                    <input type="date" value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} style={styles.input} />
                  </div>
                  <div>
                    <label style={styles.label}>Chauffeur *</label>
                    <input type="text" value={formData.chauffeur} onChange={(e) => setFormData({...formData, chauffeur: e.target.value})} style={styles.input} placeholder="Nom du chauffeur" />
                  </div>
                  <div>
                    <label style={styles.label}>Telephone *</label>
                    <input type="tel" value={formData.telephone} onChange={(e) => setFormData({...formData, telephone: e.target.value})} style={styles.input} placeholder="+224..." />
                  </div>
                  <div>
                    <label style={styles.label}>Immatriculation *</label>
                    <input type="text" value={formData.immatriculation} onChange={(e) => setFormData({...formData, immatriculation: e.target.value.toUpperCase()})} style={styles.input} placeholder="ABC-1234" />
                  </div>
                  <div>
                    <label style={styles.label}>Valeur (GNF) *</label>
                    <input type="number" value={formData.valeur} onChange={(e) => setFormData({...formData, valeur: e.target.value})} style={styles.input} min="0" placeholder="0" />
                  </div>
                </div>
              </div>
              <div style={{background: '#FFF7ED', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>💰 Depenses</h2>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px'}}>
                  {[
                    { key: 'location', label: 'Location' },
                    { key: 'fraisGare', label: 'Frais de gare' },
                    { key: 'fraisRoute', label: 'Frais de route' },
                    { key: 'fraisNzerekore', label: 'Frais Nzerekore' },
                    { key: 'fraisCaisse', label: 'Frais de caisse' },
                    { key: 'coupe', label: 'Coupe' }
                  ].map(field => (
                    <div key={field.key}>
                      <label style={styles.label}>{field.label} (GNF)</label>
                      <input type="number" value={formData[field.key]} onChange={(e) => setFormData({...formData, [field.key]: e.target.value})} style={styles.input} min="0" placeholder="0" />
                    </div>
                  ))}
                </div>
                <div style={{marginTop: '24px', paddingTop: '24px', borderTop: '2px solid #FED7AA'}}>
                  <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px'}}>
                    <div style={{background: 'white', borderRadius: '8px', padding: '16px'}}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Total depenses</p>
                      <p style={{fontSize: '24px', fontWeight: 'bold', color: '#F97316'}}>{formatCurrency(totalDepenses)}</p>
                    </div>
                    <div style={{background: 'white', borderRadius: '8px', padding: '16px'}}>
                      <p style={{fontSize: '14px', color: '#6B7280', marginBottom: '4px'}}>Revenus nets</p>
                      <p style={{fontSize: '24px', fontWeight: 'bold', color: revenus >= 0 ? '#10B981' : '#EF4444'}}>{formatCurrency(revenus)}</p>
                    </div>
                  </div>
                </div>
              </div>
              <div style={{background: '#F9FAFB', borderRadius: '12px', padding: '24px'}}>
                <h2 style={{fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', color: '#1F2937'}}>📝 Details</h2>
                <textarea value={formData.details} onChange={(e) => setFormData({...formData, details: e.target.value})} style={{...styles.input, minHeight: '100px', fontFamily: 'inherit', resize: 'vertical'}} placeholder="Notes supplementaires sur le voyage..." />
              </div>
              <div style={{display: 'flex', gap: '16px'}}>
                <button onClick={handleSubmit} style={{...styles.button, ...styles.buttonPrimary, flex: 1}}>💾 {editMode ? 'Mettre a jour' : 'Enregistrer'}</button>
                <button onClick={() => { resetForm(); setActiveSection('home'); }} style={{...styles.button, ...styles.buttonSecondary}}>Annuler</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <div>Section en cours...</div>;
}