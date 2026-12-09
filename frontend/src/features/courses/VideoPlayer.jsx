import { useLocale } from '../../i18n/provider.jsx';

export function useFileSize() {
  const { language, translate } = useLocale();
  return (bytes) => {
    const mib = bytes >= 1024 ** 2;
    const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(bytes / (mib ? 1024 ** 2 : 1024));
    return number + ' ' + translate(mib ? 'fileMiB' : 'fileKiB');
  };
}

export function VideoPlayer({ url, resource }) {
  const { translate } = useLocale();
  const size = useFileSize();
  const rendition = resource.renditions[0];
  const prepared = rendition && url + '/renditions/' + rendition.id;
  const smaller = rendition && rendition.bytes < resource.bytes;
  const source = resource.offlineUrl || prepared || url;
  return (
    <>
      <video key={source} controls playsInline preload="none" src={source} aria-label={resource.name} />
      <div className="resource-links">
        {prepared && !resource.offlineUrl && (
          <a download href={prepared + '?download=1'}>
            {translate(smaller ? 'downloadLowData' : 'downloadMp4')} <bdi>{size(rendition.bytes)}</bdi>
          </a>
        )}
        <a download href={resource.offlineUrl || url + '?download=1'}>{translate(resource.offlineUrl ? 'downloadResource' : 'downloadOriginal')} <bdi>{size(resource.bytes)}</bdi></a>
      </div>
    </>
  );
}

export function LessonResource({ schoolId, resource }) {
  const { translate } = useLocale();
  const size = useFileSize();
  const url = resource.offlineUrl || '/api/resources/' + schoolId + '/' + resource.id;
  const image = resource.mime.startsWith('image/');
  const preview = image || resource.mime === 'application/pdf';
  return (
    <li>
      <p><bdi>{resource.name}</bdi></p>
      {resource.mime.startsWith('video/') ? <VideoPlayer url={url} resource={resource} /> : (
        <>
          {image && (
            <details className="resource-image">
              <summary>{translate('previewImage')}</summary>
              <a href={url} target="_blank" rel="noopener"><img src={url} alt={resource.name} loading="lazy" /></a>
            </details>
          )}
          <div className="resource-links">
            {preview && <a href={url} target="_blank" rel="noopener">{translate('openResource')}</a>}
            <a download href={resource.offlineUrl || url + '?download=1'}>{translate('downloadResource')} <bdi>{size(resource.bytes)}</bdi></a>
          </div>
        </>
      )}
    </li>
  );
}
