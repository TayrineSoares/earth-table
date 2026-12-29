import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import loginImage from '../assets/images/accountImage.png';
import '../styles/Contact.css';
import '../styles/Unsubscribe.css';

const INVALID_COPY = "This link isn't valid. Email hello@earthtableco.ca and we'll unsubscribe you.";
const ERROR_COPY = 'Something went wrong. Please try again.';
const STILL_RECEIVE = "You'll still receive emails about your orders, account and subscription.";

const MarketingUnsubscribe = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState(token ? 'loading' : 'invalid');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function loadStatus() {
      if (!token) {
        setStatus('invalid');
        return;
      }

      setStatus('loading');
      setError('');
      try {
        const res = await fetch(
          `/api/email/unsubscribe/marketing/status?token=${encodeURIComponent(token)}`
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.status === 400) {
          setEmail('');
          setStatus('invalid');
          return;
        }
        if (res.ok) {
          setEmail(typeof data.email === 'string' ? data.email : '');
          setStatus(data.marketingOptedOut ? 'done' : 'ready');
          return;
        }
        setEmail('');
        setStatus('ready');
      } catch {
        if (cancelled) return;
        setEmail('');
        setStatus('ready');
      }
    }

    loadStatus();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleUnsubscribe = async () => {
    if (!token || saving || status === 'loading') return;

    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/email/unsubscribe/marketing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (res.status === 400) {
        setStatus('invalid');
        return;
      }
      if (!res.ok) {
        setError(ERROR_COPY);
        setStatus('ready');
        return;
      }
      setStatus('done');
    } catch {
      setError(ERROR_COPY);
      setStatus('ready');
    } finally {
      setSaving(false);
    }
  };

  const busy = status === 'loading' || saving;
  const confirmEmail = email || 'this email address';
  const doneEmail = email || 'This email address';

  return (
    <div className="unsubscribe-page">
      <div className="contact-header-image-container unsubscribe-header">
        <img className="contact-header-image" src={loginImage} alt="" />
      </div>
      <div className="page-wrapper">
        <div className="unsubscribe-column">
          {status === 'invalid' ? (
            <>
              <h1 className="unsubscribe-title">Unsubscribe from promotions?</h1>
              <p className="unsubscribe-body">{INVALID_COPY}</p>
            </>
          ) : status === 'done' ? (
            <>
              <h1 className="unsubscribe-title">You're unsubscribed</h1>
              <p className="unsubscribe-body">
                {doneEmail} will no longer receive promotions and news from Earth Table.
              </p>
              <p className="unsubscribe-note">{STILL_RECEIVE}</p>
              <p className="unsubscribe-note">
                Unsubscribed by mistake? Email hello@earthtableco.ca.
              </p>
            </>
          ) : (
            <>
              <h1 className="unsubscribe-title">Unsubscribe from promotions?</h1>
              <p className="unsubscribe-body">
                We'll stop sending promotions and news to {confirmEmail}.
              </p>
              <p className="unsubscribe-note">{STILL_RECEIVE}</p>
              {error ? <p className="unsubscribe-error">{error}</p> : null}
              <button
                type="button"
                className="unsubscribe-primary"
                onClick={handleUnsubscribe}
                disabled={busy || !token}
              >
                Unsubscribe
              </button>
            </>
          )}
          <p className="unsubscribe-home-wrap">
            <Link className="unsubscribe-home-link" to="/">Back to home</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default MarketingUnsubscribe;
