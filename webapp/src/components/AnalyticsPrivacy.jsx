import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { analytics } from '../lib/analytics';
import '../styles/analytics-privacy.css';

function ChoiceButtons({ onChoice }) {
  return <div className="ori-privacy-actions">
    <button type="button" onClick={() => onChoice('accepted')}>Aceitar cookies analíticos</button>
    <button type="button" onClick={() => onChoice('declined')}>Recusar cookies analíticos</button>
  </div>;
}

function PreferencesDialog({ choice, onChoice, onClose }) {
  const dialog = useRef(null);
  const title = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    title.current?.focus({ preventScroll: true });
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="ori-privacy-dialog" aria-labelledby="ori-privacy-dialog-title"
    data-clarity-mask="true" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <h2 ref={title} tabIndex={-1} id="ori-privacy-dialog-title">Preferências de privacidade</h2>
    <p>O site, o catálogo e sua conta funcionam com as duas opções.</p>
    <p>O Google Analytics mede visitas e interações. O Microsoft Clarity ajuda a avaliar a navegação nas áreas públicas elegíveis da página inicial e do catálogo.</p>
    <p><strong>Cookies analíticos</strong> · {choice === 'accepted' ? 'Aceitos' : choice === 'declined' ? 'Recusados' : 'Sem escolha'}</p>
    <ChoiceButtons onChoice={onChoice} />
    <button type="button" className="ori-privacy-link" onClick={onClose}>Fechar preferências</button>
  </dialog>;
}

function PrivacyControls({ choice }) {
  const [open, setOpen] = useState(false);
  const preferences = useRef(null);
  const focusAfterClose = useRef(false);

  useLayoutEffect(() => {
    if (!open && focusAfterClose.current) {
      focusAfterClose.current = false;
      preferences.current?.focus({ preventScroll: true });
    }
  }, [choice, open]);

  function close() {
    focusAfterClose.current = true;
    setOpen(false);
  }

  function decide(next) {
    close();
    analytics.setChoice(next);
  }

  const manage = <button ref={preferences} type="button" className="ori-privacy-link"
    aria-haspopup="dialog" onClick={() => setOpen(true)}>
    {choice === null ? 'Gerenciar preferências' : 'Preferências de privacidade'}
  </button>;

  return <>
    {choice === null ? <aside className="ori-privacy-banner" aria-labelledby="ori-privacy-title" data-clarity-mask="true" hidden={open}>
      <h2 id="ori-privacy-title">Privacidade e cookies</h2>
      <p>Utilizamos cookies e tecnologias de análise para entender como você utiliza nosso site e melhorar sua experiência de navegação no catálogo da ORI.</p>
      <ChoiceButtons onChoice={decide} />
      <div className="ori-privacy-links">{manage}<a className="ori-privacy-link" href="/politica-de-privacidade">Política de privacidade</a></div>
    </aside> : <aside className="ori-privacy-launcher" data-clarity-mask="true" hidden={open}>{manage}</aside>}
    {open && <PreferencesDialog choice={choice} onChoice={decide} onClose={close} />}
  </>;
}

export function AnalyticsPrivacy({ children }) {
  const location = useLocation();
  const { loading, session } = useAuth();
  const choice = useSyncExternalStore(analytics.subscribe, analytics.getChoice);
  const url = new URL(window.location.href);
  const href = url.href;
  const authenticated = Boolean(session);
  const boundary = analytics.needsClarityBoundary(url, authenticated);

  useLayoutEffect(() => {
    if (boundary) {
      window.location.replace(href);
      return;
    }
    const current = new URL(href);
    analytics.observePage(current);
    analytics.startClarity(current, !loading && !authenticated);
  }, [location.key, href, choice, loading, authenticated, boundary]);

  if (boundary) return null;
  return <>
    {children}
    {analytics.showControls && <PrivacyControls choice={choice} />}
  </>;
}
