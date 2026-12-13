import { useLocale } from '../../i18n/provider.jsx';

export function SchoolFeedback({ error, notice }) {
  const { translate } = useLocale();
  return (
    <>
      {error && <p role="alert" className="form-error">{translate(error)}</p>}
      {error === 'sessionRequired' && <p><a href="/login">{translate('login')}</a></p>}
      {notice && <p role="status" className={'form-notice' + (notice === 'sending' ? ' feedback-loading' : '')}>{translate(notice)}</p>}
    </>
  );
}
