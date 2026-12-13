'use client';
/**
 * Settings → Urgent alerts on this device (Phase 6): web push for urgent notes only.
 * Per device: the caregiver turns it on here (the browser asks for permission). On an
 * iPhone or iPad the app must be added to the Home Screen first; this says so.
 * The in-app banner works either way.
 */
import { useEffect, useState } from 'react';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { getPushKey, getPushDevices, savePushSubscription, removePushSubscription } from '@/lib/api';
import { currentSubscription, pushSupport, subscriptionBody, turnOff, turnOn } from '@/lib/push';
import { Card } from './GrownParts';
import { ErrorLine } from './GrownDialogs';
import { useGrownSound } from '@/components/sound/SoundProvider';

export default function AlertsCard() {
  const sound = useGrownSound();
  const t = useT();
  const app = useApp();
  const [support, setSupport] = useState(null); // null until checked in the browser
  const [server, setServer] = useState(null); // {enabled, public_key}
  const [on, setOn] = useState(false);
  const [devices, setDevices] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const s = pushSupport();
      if (live) setSupport(s);
      try {
        const key = await getPushKey(app.getToken);
        if (!live) return;
        setServer(key);
        let count = (await getPushDevices(app.getToken)).devices;
        if (s === 'ok' && key.enabled) {
          const sub = await currentSubscription();
          // Subscribed in this browser: make sure the API has it (it may have been removed as dead).
          if (sub) count = (await savePushSubscription(app.getToken, subscriptionBody(sub))).devices;
          if (live) setOn(Boolean(sub));
        }
        if (live) setDevices(count);
      } catch (err) {
        console.warn('Could not check the alerts:', err.message);
        if (live) setServer({ enabled: false });
      }
    })();
    return () => { live = false; };
  }, [app.getToken]);

  const switchOn = async () => {
    setBusy(true);
    setError('');
    try {
      let count = null;
      const result = await turnOn({
        getKey: () => getPushKey(app.getToken),
        save: async (body) => { count = (await savePushSubscription(app.getToken, body)).devices; },
      });
      if (result === 'on') { setOn(true); setDevices(count); sound('settingSaved'); }
      else if (result === 'denied') setSupport(pushSupport());
      else setServer({ enabled: false });
      if (result === 'denied' && pushSupport() !== 'denied') setError(t('alerts.notAllowed'));
    } catch (err) {
      console.warn('Could not turn alerts on:', err.message);
      setError(t('alerts.onFailed'));
    } finally { setBusy(false); }
  };

  const switchOff = async () => {
    setBusy(true);
    setError('');
    try {
      await turnOff({ remove: async (endpoint) => { setDevices((await removePushSubscription(app.getToken, endpoint)).devices); } });
      setOn(false);
      sound('settingSaved');
    } catch (err) {
      console.warn('Could not turn alerts off:', err.message);
      setError(t('alerts.offFailed'));
    } finally { setBusy(false); }
  };

  const line = support === 'ios-install' ? 'alerts.iosInstall'
    : support === 'unsupported' ? 'alerts.unsupported'
      : support === 'denied' ? 'alerts.blocked'
        : server && !server.enabled ? 'alerts.serverOff' : null;
  return (
    <Card title={t('alerts.title')}>
      <p className="g-note">{t('alerts.body')}</p>
      {line ? <p className="g-note alerts-line" data-alerts={support === 'ok' ? 'server-off' : support}>{t(line)}</p> : support && server && (
        <>
          <p className="alerts-state" data-alerts={on ? 'on' : 'off'}>{t(on ? 'alerts.isOn' : 'alerts.isOff')}</p>
          <ErrorLine text={error} />
          <div className="g-actions g-actions--start">
            {on
              ? <button type="button" className="g-btn" onClick={switchOff} disabled={busy}>{t('alerts.turnOff')}</button>
              : <button type="button" className="g-btn g-btn--dark" onClick={switchOn} disabled={busy}>{busy ? t('alerts.turningOn') : t('alerts.turnOn')}</button>}
          </div>
        </>
      )}
      {devices > 0 && <p className="g-note alerts-devices">{t('alerts.devices', { count: devices })}</p>}
    </Card>
  );
}
