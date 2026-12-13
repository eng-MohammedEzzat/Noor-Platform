import { useEffect, useRef, useState } from 'react';
import { meetingRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { errorKey } from '../schools/useSchoolData.js';
import { PageHeader } from '../../app/ui.jsx';

export function LobbyPage({ schoolId, meetingId }) {
  const { translate, language } = useLocale();
  const [meeting, setMeeting] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState(null);
  const [pollError, setPollError] = useState(null);
  const [roomFailed, setRoomFailed] = useState(false);
  const [camera, setCamera] = useState('off');
  const [microphone, setMicrophone] = useState(true);
  const joined = useRef(false);
  const generation = useRef(0);
  const path = schoolId + '/' + meetingId;
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    let timer;
    async function refresh() {
      const started = generation.current;
      try {
        const current = await meetingRequest(path, undefined, controller.signal);
        if (!live || started !== generation.current) return;
        setMeeting(current);
        if (joined.current && !current.canHost && current.admission !== 'admitted') {
          joined.current = false;
          setSession(null);
        }
        setPollError(null);
      } catch (failure) {
        if (!live || controller.signal.aborted || started !== generation.current) return;
        setPollError(errorKey(failure));
        if (failure.status === 401 || failure.status === 403 || failure.status === 404) {
          joined.current = false;
          setSession(null);
        }
      } finally {
        if (live) timer = setTimeout(() => void refresh(), 1500);
      }
    }
    void refresh();
    return () => {
      live = false;
      controller.abort();
      clearTimeout(timer);
      generation.current++;
    };
  }, [path]);
  async function action(suffix) {
    setBusy(true);
    setError(null);
    generation.current++;
    try {
      const result = await meetingRequest(path + '/' + suffix, {});
      if (suffix === 'start') setMeeting(result);
      else {
        const current = await meetingRequest(path);
        setMeeting(current);
      }
    } catch (failure) {
      setError(errorKey(failure));
    } finally {
      setBusy(false);
    }
  }
  async function join(audioOnly) {
    setBusy(true);
    setRoomFailed(false);
    setError(null);
    generation.current++;
    try {
      let room;
      try {
        room = await import('./MeetingRoom.jsx');
      } catch {
        setRoomFailed(true);
        return;
      }
      const issued = await meetingRequest(path + '/join', {});
      joined.current = true;
      setSession({
        Room: room.MeetingRoom,
        credentials: issued,
        choices: { camera: audioOnly ? 'off' : camera, microphone },
      });
    } catch (failure) {
      setError(errorKey(failure));
    } finally {
      setBusy(false);
    }
  }
  function leave() {
    joined.current = false;
    setSession(null);
  }
  const admitted = meeting && (meeting.canHost || meeting.admission === 'admitted');
  const terminal = meeting?.admission === 'removed' || meeting?.admission === 'denied';
  return (
    <section className="school-section meeting-page">
      <PageHeader
        title={meeting?.title || translate('meetings')}
        description={translate('meetingLobbyIntro')}
        backHref={'/schools/' + schoolId + '/meetings'}
        backLabel={translate('meetings')}
      />
      <nav className="school-nav">
        <a href={'/schools/' + schoolId + '/meetings'}>{translate('meetings')}</a>
        <a href={'/schools/' + schoolId + '/shared-boards'} target="_blank" rel="noreferrer">
          {translate('sharedBoards')}
        </a>
      </nav>
      {(pollError || error) && (
        <p role="alert" className="form-error">
          {translate(pollError || error)}
        </p>
      )}
      {!meeting && !pollError && !error && <p role="status">{translate('sending')}</p>}
      {meeting && (
        <>
          <p>
            <time dateTime={meeting.startsAt}>
              {new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
                new Date(meeting.startsAt),
              )}
            </time>{' '}
            · {translate('meetingState_' + meeting.status)}
          </p>
          <p>
            {translate('meetingCapacityLabel')}: {meeting.capacity}
          </p>
          {meeting.canHost && meeting.status === 'scheduled' && (
            <button className="primary" disabled={busy} type="button" onClick={() => void action('start')}>
              {translate('meetingStart')}
            </button>
          )}
          {!meeting.canHost && !meeting.admission && (
            <button disabled={busy} type="button" onClick={() => void action('admission')}>
              {translate('meetingRequest')}
            </button>
          )}
          {meeting.admission === 'waiting' && <p role="status">{translate('meetingWaiting')}</p>}
          {terminal && (
            <p role="alert">
              {translate(meeting.admission === 'removed' ? 'meetingRemoved' : 'meetingDenied')}
            </p>
          )}
          {admitted && meeting.status === 'started' && !session && (
            <div className="meeting-join-options">
              <h2>{translate('meetingBeforeJoin')}</h2>
              <label className="field">
                {translate('meetingCameraChoice')}
                <select value={camera} onChange={(event) => setCamera(event.target.value)}>
                  <option value="off">{translate('meetingCameraOffChoice')}</option>
                  <option value="user">{translate('meetingCameraFront')}</option>
                  <option value="environment">{translate('meetingCameraBack')}</option>
                </select>
              </label>
              <label className="meeting-check">
                <input
                  type="checkbox"
                  checked={microphone}
                  onChange={(event) => setMicrophone(event.target.checked)}
                />
                {translate('meetingMicChoice')}
              </label>
              <div className="meeting-controls">
                <button className="primary" disabled={busy} type="button" onClick={() => void join(false)}>
                  {translate('meetingJoin')}
                </button>
                <button disabled={busy} type="button" onClick={() => void join(true)}>
                  {translate('meetingJoinAudio')}
                </button>
              </div>
            </div>
          )}
          {busy && <p role="status">{translate('sending')}</p>}
          {roomFailed && !session && (
            <div role="alert" className="form-error">
              <p>{translate('meetingConnectionFailed')}</p>
              <button type="button" onClick={() => location.reload()}>
                {translate('reloadPage')}
              </button>
            </div>
          )}
          {session && (
            <session.Room credentials={session.credentials} choices={session.choices} onLeave={leave} />
          )}
          {meeting.canHost && (
            <section>
              <h2>{translate('meetingParticipants')}</h2>
              <p>{translate('meetingHostMuteHint')}</p>
              <ul className="school-list">
                {meeting.participants?.map((participant) => (
                  <li key={participant.userId} className="meeting-participant">
                    <bdi>{participant.displayName}</bdi>
                    <span>{translate('meetingAdmission_' + participant.status)}</span>
                    <div className="meeting-controls">
                      {participant.status === 'waiting' &&
                        ['admit', 'deny'].map((command) => (
                          <button
                            key={command}
                            type="button"
                            disabled={busy}
                            aria-label={translate('meetingAction_' + command) + ' ' + participant.displayName}
                            onClick={() => void action('participants/' + participant.userId + '/' + command)}
                          >
                            {translate('meetingAction_' + command)}
                          </button>
                        ))}
                      {participant.status === 'admitted' &&
                        ['mute', 'remove'].map((command) => (
                          <button
                            key={command}
                            type="button"
                            disabled={busy}
                            aria-label={translate('meetingAction_' + command) + ' ' + participant.displayName}
                            onClick={() => void action('participants/' + participant.userId + '/' + command)}
                          >
                            {translate('meetingAction_' + command)}
                          </button>
                        ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
