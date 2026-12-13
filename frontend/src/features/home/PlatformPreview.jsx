import { useRef, useState } from 'react';
import { useLocale } from '../../i18n/provider.jsx';

export function PlatformPreview() {
  const { translate } = useLocale();
  const video = useRef(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);

  async function play() {
    try {
      await video.current.play();
    } catch {
      setFailed(true);
    }
  }

  return (
    <aside className="brand-panel entry-panel entry-video-panel" aria-labelledby="intro-video-title">
      <div className="entry-panel-top">{translate('entryPreviewLabel')}</div>
      <div className="entry-video-content">
        <div className="entry-video-copy">
          <h2 id="intro-video-title">{translate('introVideoTitle')}</h2>
          <p>{translate('introVideoDescription')}</p>
        </div>
        <div className="entry-video-player">
          <video
            ref={video}
            controls={started}
            playsInline
            preload="none"
            poster="/videos/noor-teaser-poster.webp"
            aria-label={translate('introVideoTitle')}
            onPlay={() => setStarted(true)}
            onEnded={() => setStarted(false)}
            onError={() => setFailed(true)}
          >
            <source src="/videos/noor-teaser.mp4" type="video/mp4" />
            <track kind="captions" src="/videos/noor-teaser-ar.vtt" srcLang="ar" label="العربية" />
            <a href="/videos/noor-teaser.mp4">{translate('introVideoOpen')}</a>
          </video>
          {!started && !failed && (
            <button type="button" className="entry-video-play" onClick={play}>
              <span className="entry-video-play-label">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7Z" /></svg>
                {translate('introVideoPlay')}
              </span>
            </button>
          )}
        </div>
        {failed ? (
          <p className="entry-video-message" role="alert">
            {translate('introVideoError')} <a href="/videos/noor-teaser.mp4">{translate('introVideoOpen')}</a>
          </p>
        ) : (
          <p className="entry-video-meta">{translate('introVideoDuration')}</p>
        )}
      </div>
    </aside>
  );
}
