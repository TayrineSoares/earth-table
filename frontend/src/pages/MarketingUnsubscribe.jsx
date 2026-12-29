import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import FeedbackDialog from '../components/FeedbackDialog';
import loginImage from '../assets/images/accountImage.png';
import '../styles/Contact.css';
import '../styles/Unsubscribe.css';

const MarketingUnsubscribe = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState(token ? 'ready' : 'missing');
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleUnsubscribe = async () => {
    if (!token) {
      setDialog({
        icon: 'alert',
        title: 'Link missing',
        body: 'This unsubscribe link is missing or incomplete.',
        primaryLabel: 'Got it',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/email/unsubscribe/marketing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus('error');
        setDialog({
          icon: 'alert',
          title: 'Could not unsubscribe',
          body: data.error || 'This unsubscribe link is invalid.',
          primaryLabel: 'Got it',
        });
        return;
      }
      setStatus('ok');
    } catch {
      setStatus('error');
      setDialog({
        icon: 'alert',
        title: 'Could not unsubscribe',
        body: 'Something went wrong. Please try again, or email hello@earthtableco.ca.',
        primaryLabel: 'Got it',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="unsubscribe-page">
      <div className="contact-header-image-container">
        <img className="contact-header-image" src={loginImage} alt="" />
      </div>
      <div className="page-wrapper">
        <h1 className="unsubscribe-title">Promotions and news</h1>
        {status === 'ok' ? (
          <>
            <p className="unsubscribe-body">
              You've unsubscribed from promotions and news from Earth Table.
            </p>
            <p className="unsubscribe-body">
              You'll still receive emails about your orders and account.
            </p>
          </>
        ) : (
          <>
            <p className="unsubscribe-body">
              {status === 'missing'
                ? 'This unsubscribe link is missing or incomplete.'
                : 'Confirm that you want to stop promotions and news from Earth Table. Order, account, and subscription emails will continue.'}
            </p>
            <button
              type="button"
              className="unsubscribe-home"
              onClick={handleUnsubscribe}
              disabled={saving || !token}
            >
              {saving ? 'Unsubscribing…' : 'Unsubscribe'}
            </button>
          </>
        )}
        {status === 'ok' ? (
          <Link className="unsubscribe-home" to="/">Back to home</Link>
        ) : (
          <p className="unsubscribe-body">
            <Link className="unsubscribe-home" to="/">Back to home</Link>
          </p>
        )}
      </div>
      <FeedbackDialog dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
};

export default MarketingUnsubscribe;
