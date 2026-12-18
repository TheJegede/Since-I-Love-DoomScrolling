import { useState } from 'react';
import { Bookmark } from 'lucide-react';
import { supabase } from '../supabaseClient';

// A failed sign-in link (expired, already used) lands here with the reason in the URL;
// supabase-js leaves it there, so show it instead of a silent login screen.
const linkError = () => {
  const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
  return params.get('error_description');
};

export default function Login() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle');  // 'idle' | 'sending' | 'sent'
  const [error, setError] = useState(() => {
    const reason = linkError();
    return reason && `That sign-in link didn't work: ${reason}. Request a new one below.`;
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setStatus('sending');
    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      // Sign-ups are off in Supabase too: only the owner's existing account can get a link.
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    if (sendError) {
      setError(sendError.message);
      setStatus('idle');
    } else {
      setStatus('sent');
    }
  };

  return (
    <main className="login-shell">
      <section className="login-panel">
        <h1 className="brand"><Bookmark size={21} fill="currentColor" /> Transcriber</h1>
        <p className="login-copy">Sign in with a link sent to your email.</p>
        <form className="form-stack" onSubmit={handleSubmit}>
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={status === 'sending'}
          />
          <button type="submit" className="primary" disabled={status === 'sending' || !email.trim()}>
            {status === 'sending' ? 'Sending…' : 'Send sign-in link'}
          </button>
        </form>
        {status === 'sent' && <p className="login-status" role="status">Check your email for a sign-in link.</p>}
        {error && <p className="login-status login-status--error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
