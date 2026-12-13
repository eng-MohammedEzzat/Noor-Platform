import { useLocale } from '../i18n/provider.jsx';

export function Brand({ href = '/' }) {
  const { translate } = useLocale();
  return <a className="brand-link noor-brand" href={href} aria-label={translate('brand')}>
    <img className="noor-brand-symbol" src="/noor-mark-v2.svg" width="48" height="48" alt="" decoding="async" />
    <span className="noor-brand-wordmark" aria-hidden="true">
      <strong translate="no">{translate('brandName')}</strong>
      <span>{translate('brandDescriptor')}</span>
    </span>
  </a>;
}
