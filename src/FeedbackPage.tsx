import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import './FeedbackPage.css';

export default function FeedbackPage({ onBack }: { onBack: () => void }) {
  const [category, setCategory] = useState('Suggestion');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { submitFeedback } = await import('./firebaseClient');
      await submitFeedback(category, message, email);
      setSubmitted(true);
      setMessage('');
      setEmail('');
    } catch {
      setError('We couldn’t send your feedback right now. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="feedback-page settings-page fade">
    <button className="back" type="button" onClick={onBack}><ArrowLeft size={16} /> Home</button>
    <div className="settings-hero"><span className="eyebrow">HELP US IMPROVE</span><h1>Send feedback</h1><p>Tell us what’s working, what could be better, or report a problem.</p></div>
    <form className="feedback-card" onSubmit={submit}>
      <label htmlFor="feedback-category">What’s this about?</label>
      <select id="feedback-category" value={category} onChange={event => setCategory(event.target.value)}>
        <option>Suggestion</option><option>Problem</option><option>Something I like</option><option>Other</option>
      </select>
      {submitted && <p className="feedback-success" role="status">Thanks for your feedback. It’s been sent.</p>}
      <label htmlFor="feedback-message">Your feedback</label>
      <textarea id="feedback-message" required minLength={3} maxLength={5000} rows={7} value={message} onChange={event => setMessage(event.target.value)} placeholder="Share as much detail as you like…" />
      <label htmlFor="feedback-email">Email <span>(optional, if you’d like a reply)</span></label>
      <input id="feedback-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
      <button className="primary feedback-submit" type="submit" disabled={busy || message.trim().length < 3}>{busy ? 'Sending…' : 'Send feedback'} {!busy && <ArrowRight size={16} />}</button>
      {error && <p className="feedback-error" role="alert">{error}</p>}
    </form>
  </section>;
}
