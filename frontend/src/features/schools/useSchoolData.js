import { useCallback, useEffect, useState } from 'react';
import { ApiRequestError } from '../../app/api-client.js';

export function errorKey(error) {
  const offlineErrors = ['offlineMissingFile', 'offlineCourseMissing', 'offlineQuotaExceeded',
    'offlineVersionChanged', 'offlineDownloadFailed', 'offlineAccountMismatch', 'offlineUnavailable',
    'offlineStorageError', 'offlineSyncFailed', 'sessionRequired'];
  return error instanceof ApiRequestError || offlineErrors.includes(error?.message) ? error.message : 'unexpectedError';
}

export function useSchoolData(load) {
  const [data, setData] = useState();
  const [error, setError] = useState();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(undefined);
    setLoading(true);
    load(AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])).then((value) => {
      if (!controller.signal.aborted) setData(value);
    }, (failure) => {
      if (!controller.signal.aborted) {
        setData(undefined);
        setError(errorKey(failure));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [load, revision]);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return { data, error, refresh, loading };
}

export function useSchoolAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState();
  const [notice, setNotice] = useState();
  async function run(action, success) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await action();
      setNotice(success);
    } catch (failure) {
      setError(errorKey(failure));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, notice, run };
}
