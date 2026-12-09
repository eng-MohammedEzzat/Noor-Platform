import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { resourceFormats } from '@learning/contracts/resources';
import { ApiRequestError } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { useFileSize } from './VideoPlayer.jsx';

const formats = Object.entries(resourceFormats);
const accept = formats.flatMap(([, extensions]) => extensions).join(',');

async function readResponse(response) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ApiRequestError(payload?.messageKey ?? 'unexpectedError', response.status);
  return payload;
}

function uploadResource(url, file, mime, signal) {
  return fetch(url, {
    method: 'POST', body: file, credentials: 'same-origin', signal,
    headers: { 'X-Learning-Request': '1', 'Content-Type': mime, 'X-Learning-Filename': encodeURIComponent(file.name) },
  }).then(readResponse);
}

export function ResourceUpload({ schoolId, courseId, lessonId }) {
  const { translate } = useLocale();
  const size = useFileSize();
  const inputId = useId();
  const input = useRef(null);
  const path = '/api/resources/' + schoolId + '/courses/' + courseId + '/lessons/' + lessonId;
  const load = useCallback((signal) => fetch(path, { signal }).then(readResponse), [path]);
  const { data: resources, error, refresh } = useSchoolData(load);
  const action = useSchoolAction();
  const [replacement, setReplacement] = useState('');
  const selected = resources?.find(({ id }) => id === replacement);
  const active = useRef(null);
  const processing = resources?.some(({ status }) => status === 'processing');

  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(refresh, 4_000);
    return () => window.clearInterval(timer);
  }, [processing, refresh]);
  useEffect(() => () => active.current?.abort(), []);

  function upload() {
    const file = input.current?.files?.[0];
    if (!file) return;
    const mime = formats.find(([, extensions]) => extensions.some((ext) => file.name.toLowerCase().endsWith(ext)))?.[0];
    const controller = new AbortController();
    active.current = controller;
    void action.run(async () => {
      try {
        if (!mime) throw new ApiRequestError('resourceTypeUnsupported', 415);
        await uploadResource(path + (replacement ? '/' + replacement : ''), file, mime, controller.signal);
        if (input.current) input.current.value = '';
        setReplacement('');
        refresh();
      } finally {
        active.current = null;
      }
    }, 'resourceUploaded');
  }

  return (
    <div className="resource-upload">
      <h4>{translate('lessonResources')}</h4>
      <SchoolFeedback error={error ?? action.error} notice={action.notice} />
      <ul className="school-list">
        {resources?.map(({ id, name, bytes, status, readyVersion, version }) => (
          <li key={id} className="school-row">
            <span><bdi>{name}</bdi> · <bdi>{size(bytes)}</bdi> · {translate('resource_' + status)}
              {readyVersion && readyVersion !== version ? ' · ' + translate('previousFileReady') : ''}
            </span>
          </li>
        ))}
      </ul>
      <label className="field">{translate('resourceVersion')}
        <select value={replacement} disabled={action.busy} onChange={(event) => setReplacement(event.target.value)}>
          <option value="">{translate('newResource')}</option>
          {resources?.filter(({ status }) => status !== 'processing').map(({ id, name }) =>
            <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <div className="field">
        <label htmlFor={inputId}>{translate(selected ? 'replacementFile' : 'selectResource')}</label>
        <input id={inputId} type="file" accept={accept} ref={input} disabled={action.busy} />
        <small>{translate('resourceFormats')}</small>
      </div>
      <div className="school-actions">
        <button type="button" disabled={action.busy} onClick={upload}>{translate(action.busy ? 'uploadingResource' : 'uploadResource')}</button>
        {action.busy && <button type="button" onClick={() => active.current?.abort()}>{translate('cancelUpload')}</button>}
        {!action.busy && <button type="button" onClick={refresh}>{translate('refreshResources')}</button>}
      </div>
    </div>
  );
}
