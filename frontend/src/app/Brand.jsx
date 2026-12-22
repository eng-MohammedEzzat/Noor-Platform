import wordmark from './noor-wordmark.svg';
import { useLocale } from '../i18n/provider.jsx';

export function Brand({ href = '/' }) {
  const { translate } = useLocale();
  return (
    <a className="brand-link noor-brand" href={href} aria-label={translate('brand')}>
      <img src={wordmark} width="944" height="416" alt="Noor" />
    </a>
  );
}
