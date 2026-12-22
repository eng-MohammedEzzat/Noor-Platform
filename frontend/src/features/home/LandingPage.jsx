import { useEffect, useState } from 'react';
import { Brand } from '../../app/Brand.jsx';
import { InterfaceIcon } from '../../app/ui.jsx';
import { useLocale } from '../../i18n/provider.jsx';
import schoolArabic from './school-ar.png';
import schoolEnglish from './school-en.png';
import './landing.css';

const features = [
  ['courses', 'entryLessonTitle', 'entryLessonText'],
  ['meetings', 'entryLiveTitle', 'entryLiveText'],
  ['assignments', 'entryWorkTitle', 'entryWorkText'],
  ['offlineDownloads', 'entryOfflineTitle', 'entryOfflineText'],
];

function Splash() {
  const { translate } = useLocale();
  const [visible, setVisible] = useState(() =>
    location.pathname === '/' && !location.hash &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !sessionStorage.getItem('noor-welcome-seen')
  );

  useEffect(() => {
    if (!visible) return;
    sessionStorage.setItem('noor-welcome-seen', '1');
    const timer = setTimeout(() => setVisible(false), 1900);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;
  return (
    <div className="noor-splash" aria-hidden="true">
      <span className="splash-brand">
        <svg className="splash-book" viewBox="92 122 620 480" fill="#ffca62">
          <g className="splash-pages">
            <path d="M217 333 244 337V509Q329 510 374 570Q304 534 217 538Z" />
            <path d="M588 333 561 337V509Q476 510 431 570Q501 534 588 538Z" />
            <path fill="white" d="M265 307C339 320 392 366 392 442V561Q346 502 265 490Z" />
            <path fill="white" d="M541 307C467 320 413 366 413 442V561Q459 502 541 490Z" />
          </g>
          <path className="splash-star" d="M402 154 428 230 505 256 428 281 402 357 377 281 300 256 377 230Z" />
          <g className="splash-sparks">
            <path d="M185 209l8 24 24 8-24 8-8 24-8-24-24-8 24-8Z M662 243l6 18 18 6-18 6-6 18-6-18-18-6 18-6Z" />
            <circle cx="561" cy="170" r="9" />
            <circle cx="123" cy="379" r="7" />
          </g>
        </svg>
        <span>{translate('brand')}</span>
      </span>
    </div>
  );
}

function LandingHeader() {
  const { translate, language, selectLanguage } = useLocale();
  const nextLanguage = language === 'ar' ? 'en' : 'ar';
  return (
    <header className="landing-header">
      <div className="landing-wrap">
        <Brand />
        <nav aria-label={translate('brand')}>
          <a href="#features">{translate('entryBenefits')}</a>
          <a href="#start">{translate('entryStart')}</a>
          <a href="#faq">{translate('entryQuestions')}</a>
        </nav>
        <div className="landing-tools">
          <button type="button" lang={nextLanguage} onClick={() => selectLanguage(nextLanguage)}>
            <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" />
              <ellipse cx="12" cy="12" rx="4.2" ry="9.5" />
              <path d="M2.5 12h19" />
            </svg>
            {nextLanguage === 'en' ? 'English' : 'العربية'}
          </button>
          <a className="landing-login" href="/login">{translate('login')}</a>
        </div>
      </div>
    </header>
  );
}

function GettingStarted() {
  const { translate } = useLocale();
  const [teacher, setTeacher] = useState(false);
  const steps = translate(teacher ? 'entryTeacherSteps' : 'entryStudentSteps');
  return (
    <section id="start" className="landing-start landing-wrap">
      <div>
        <h2>{translate('entryStart')}</h2>
        <div className="landing-roles">
          <button type="button" aria-pressed={!teacher} onClick={() => setTeacher(false)}>
            {translate('entryStudent')}
          </button>
          <button type="button" aria-pressed={teacher} onClick={() => setTeacher(true)}>
            {translate('entryTeacher')}
          </button>
        </div>
      </div>
      <ol aria-live="polite">
        {steps.map(step => <li key={step}>{step}</li>)}
      </ol>
    </section>
  );
}

export function LandingPage() {
  const { translate, language } = useLocale();
  return (
    <div className="landing">
      <Splash />
      <a className="skip-to-content" href="#main-content">{translate('skipToContent')}</a>
      <LandingHeader />
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero landing-wrap">
          <div>
            <div className="landing-label">
              <InterfaceIcon name="schools" width="26" height="26" />
              {translate('brand')}
            </div>
            <h1>{translate('entryHeadline')}</h1>
            <p>{translate('entryLead')}</p>
            <div className="landing-actions">
              <a className="primary" href="/register">
                {translate('entryCreateAccount')}
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 12h16m-7-7 7 7-7 7" />
                </svg>
              </a>
              <a href="#features">
                {translate('entryExplore')}
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </a>
            </div>
          </div>
          <div className="landing-preview">
            <div className="landing-phone">
              <img
                src={language === 'ar' ? schoolArabic : schoolEnglish}
                alt={translate('entryPhonePreview')}
                width="856"
                height={language === 'ar' ? 1732 : 1832}
                fetchPriority="high"
              />
            </div>
          </div>
        </section>
        <section id="features" className="landing-benefits" aria-label={translate('entryFeatures')}>
          <div className="landing-wrap">
            <h2>{translate('entryBenefitsTitle')}</h2>
            <div className="landing-grid">
              {features.map(([icon, title, description]) => (
                <article key={icon}>
                  <InterfaceIcon name={icon} width="28" height="28" />
                  <h3>{translate(title)}</h3>
                  <p>{translate(description)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <GettingStarted />
        <section id="faq" className="landing-faq landing-wrap">
          <h2>{translate('entryQuestions')}</h2>
          <div>
            {translate('entryFaq').map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
