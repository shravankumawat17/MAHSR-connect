import { useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useDictation } from '../hooks/useDictation';
import './support.css';

const SUPPORT_RECIPIENT = 'shrvankumawat817@gamail.com';
const RECIPIENT_KEY = 'mahsr_support_recipient';
const EMAIL_KEY = 'mahsr_support_email';

const CATEGORIES = [
  {
    id: 'booking',
    label: 'Booking or ticket problem',
    example:
      'I booked a ticket but it is not showing in My Trip. My booking reference is ____. Please help me retrieve the ticket.',
  },
  {
    id: 'payment',
    label: 'Payment or refund problem',
    example:
      'I was charged ₹____ twice for the same booking. Please check the duplicate payment and process a refund.',
  },
  {
    id: 'seat',
    label: 'Seat or coach problem',
    example:
      'My booked seat C2/12A was changed without notice. Please restore the seat shown on my ticket or offer an equivalent seat.',
  },
  {
    id: 'delay',
    label: 'Delay or missed connection',
    example:
      'Train H1 was delayed by ____ minutes and I missed my onward bus at Ahmedabad. Please advise on compensation for the missed connection.',
  },
  {
    id: 'station',
    label: 'Station or accessibility help',
    example:
      'I need step-free access at ____ station. The lift was closed and I could not reach the platform with my luggage.',
  },
  {
    id: 'other',
    label: 'Other',
    example:
      'Please describe your issue here. Include the journey date, train service and any booking reference so we can help faster.',
  },
] as const;

type CategoryId = (typeof CATEGORIES)[number]['id'];

function readStored(key: string, fallback: string): string {
  try {
    return sessionStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export default function Support({ navigate }: { navigate: (to: string) => void }) {
  const { user, lang } = useApp();

  const [passengerEmail, setPassengerEmail] = useState(
    readStored(EMAIL_KEY, user?.email || '')
  );
  const [recipient, setRecipient] = useState(readStored(RECIPIENT_KEY, SUPPORT_RECIPIENT));
  const [category, setCategory] = useState<CategoryId>('booking');
  const [complaint, setComplaint] = useState<string>(CATEGORIES[0].example);
  const [subject, setSubject] = useState('');
  const [subjectTouched, setSubjectTouched] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; recipient?: string; complaint?: string }>({});
  const [notice, setNotice] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const emailRef = useRef<HTMLInputElement>(null);
  const recipientRef = useRef<HTMLInputElement>(null);
  const complaintRef = useRef<HTMLTextAreaElement>(null);

  const dictationLang =
    lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : lang === 'gu' ? 'gu-IN' : 'en-IN';
  const dictation = useDictation({
    lang: dictationLang,
    onFinal: (text) => {
      setComplaint((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
      setNotice('Dictation added to the complaint. Review and edit the text before creating the draft.');
    },
  });

  const categoryLabel = useMemo(
    () => CATEGORIES.find((entry) => entry.id === category)?.label || 'Other',
    [category]
  );

  const effectiveSubject = useMemo(() => {
    const base = `[MAHSR Connect] ${categoryLabel}`;
    return subjectTouched && subject.trim() ? subject.trim() : base;
  }, [categoryLabel, subject, subjectTouched]);

  const draftBody = useMemo(
    () =>
      [
        'Hello MAHSR Connect support,',
        '',
        `Passenger email: ${passengerEmail || '(not provided)'}`,
        `Category: ${categoryLabel}`,
        '',
        complaint.trim() || '(no complaint details provided)',
        '',
        'This draft was created in the MAHSR Connect demo support form. It has not been sent automatically.',
      ].join('\n'),
    [passengerEmail, categoryLabel, complaint]
  );

  const draftText = useMemo(
    () => `To: ${recipient}\nSubject: ${effectiveSubject}\n\n${draftBody}`,
    [recipient, effectiveSubject, draftBody]
  );

  const chooseCategory = (next: CategoryId) => {
    const previousExample = CATEGORIES.find((entry) => entry.id === category)?.example || '';
    const nextEntry = CATEGORIES.find((entry) => entry.id === next);
    setCategory(next);
    if (nextEntry && (!complaint.trim() || complaint === previousExample)) {
      setComplaint(nextEntry.example);
    }
  };

  const validate = () => {
    const next: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(passengerEmail.trim())) {
      next.email = 'Enter a valid passenger email so support can reply.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) {
      next.recipient = 'Enter a valid support recipient email.';
    }
    if (!complaint.trim()) {
      next.complaint = 'Describe the issue before creating a draft.';
    }
    setErrors(next);
    if (next.email) emailRef.current?.focus();
    else if (next.recipient) recipientRef.current?.focus();
    else if (next.complaint) complaintRef.current?.focus();
    return Object.keys(next).length === 0;
  };

  const persistDraftFields = () => {
    try {
      sessionStorage.setItem(EMAIL_KEY, passengerEmail.trim());
      sessionStorage.setItem(RECIPIENT_KEY, recipient.trim());
    } catch {
      // ignore storage limits
    }
  };

  const openDraft = () => {
    if (!validate()) return;
    persistDraftFields();
    const mailto = `mailto:${encodeURIComponent(recipient.trim())}?subject=${encodeURIComponent(
      effectiveSubject
    )}&body=${encodeURIComponent(draftBody)}`;
    setNotice(
      'Opening your email app with the draft. Nothing is sent until you press Send there. If no app opens, use Copy draft.'
    );
    window.location.href = mailto;
  };

  const copyDraft = async () => {
    if (!validate()) return;
    persistDraftFields();
    const ok = await copyText(draftText);
    setCopyState(ok ? 'copied' : 'failed');
    setNotice(
      ok
        ? 'Draft copied. Paste it into your email app and review before sending.'
        : 'Could not copy automatically. Select the draft text below and copy it manually.'
    );
  };

  return (
    <div className="account-page support-page">
      <header className="account-page-head">
        <div>
          <span className="eyebrow">Support</span>
          <h1>Raise an issue</h1>
          <p>
            Tell us what went wrong. We prepare an email draft for you to review in your own email
            app. Nothing is sent from this page.
          </p>
        </div>
        <div className="account-page-actions">
          <button type="button" className="btn-outline" onClick={() => navigate('/dashboard')}>
            Back to dashboard
          </button>
        </div>
      </header>

      <div className="support-layout">
        <section className="panel support-form" aria-labelledby="support-form-title">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Step 1</span>
              <h2 id="support-form-title">Complaint details</h2>
            </div>
          </div>

          <div className="field">
            <label htmlFor="support-email">Passenger email</label>
            <input
              id="support-email"
              ref={emailRef}
              type="email"
              autoComplete="email"
              value={passengerEmail}
              placeholder="you@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'support-email-error' : undefined}
              onChange={(event) => {
                setPassengerEmail(event.target.value);
                setErrors((prev) => ({ ...prev, email: undefined }));
              }}
            />
            {errors.email && (
              <p id="support-email-error" className="support-error" role="alert">
                {errors.email}
              </p>
            )}
          </div>

          <fieldset className="support-categories">
            <legend>Category</legend>
            <div className="support-category-grid" role="radiogroup" aria-label="Issue category">
              {CATEGORIES.map((entry) => (
                <label
                  key={entry.id}
                  className={`support-category${category === entry.id ? ' is-active' : ''}`}
                >
                  <input
                    type="radio"
                    name="support-category"
                    value={entry.id}
                    checked={category === entry.id}
                    onChange={() => chooseCategory(entry.id)}
                  />
                  <span>{entry.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="field">
            <div className="support-field-head">
              <label htmlFor="support-complaint">Complaint</label>
              <button
                type="button"
                className={`btn-ghost support-dictate${dictation.listening ? ' is-listening' : ''}`}
                onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
                aria-pressed={dictation.listening}
              >
                {dictation.listening ? 'Stop dictation' : 'Dictate complaint'}
              </button>
            </div>
            <textarea
              id="support-complaint"
              ref={complaintRef}
              rows={7}
              value={complaint}
              aria-invalid={Boolean(errors.complaint)}
              aria-describedby={errors.complaint ? 'support-complaint-error' : 'support-complaint-hint'}
              onChange={(event) => {
                setComplaint(event.target.value);
                setErrors((prev) => ({ ...prev, complaint: undefined }));
              }}
            />
            <p id="support-complaint-hint" className="support-hint">
              The example is editable. Add journey dates, train numbers and booking references where
              you can.
            </p>
            {errors.complaint && (
              <p id="support-complaint-error" className="support-error" role="alert">
                {errors.complaint}
              </p>
            )}
            <p className="support-dictation-status" role="status" aria-live="polite">
              {dictation.message ||
                (dictation.supported
                  ? 'Voice dictation adds text to the complaint. You can keep typing or editing.'
                  : 'Voice dictation is not supported in this browser. Type your complaint instead.')}
            </p>
          </div>

          <div className="field">
            <label htmlFor="support-subject">Email subject</label>
            <input
              id="support-subject"
              type="text"
              value={subjectTouched ? subject : effectiveSubject}
              onChange={(event) => {
                setSubjectTouched(true);
                setSubject(event.target.value);
              }}
            />
          </div>

          <div className="field">
            <label htmlFor="support-recipient">Support recipient</label>
            <input
              id="support-recipient"
              ref={recipientRef}
              type="email"
              value={recipient}
              aria-invalid={Boolean(errors.recipient)}
              aria-describedby="support-recipient-note"
              onChange={(event) => {
                setRecipient(event.target.value);
                setErrors((prev) => ({ ...prev, recipient: undefined }));
              }}
            />
            {errors.recipient && (
              <p className="support-error" role="alert">
                {errors.recipient}
              </p>
            )}
            <p id="support-recipient-note" className="support-hint support-hint-warn">
              Demo value: <code>{SUPPORT_RECIPIENT}</code>. Verify the spelling before presenting —
              it may be a typo. The recipient field is editable and nothing is sent from here.
            </p>
          </div>
        </section>

        <aside className="panel support-preview" aria-labelledby="support-preview-title">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Step 2</span>
              <h2 id="support-preview-title">Email draft</h2>
            </div>
          </div>

          <dl className="support-preview-meta">
            <div>
              <dt>To</dt>
              <dd>{recipient || '—'}</dd>
            </div>
            <div>
              <dt>Subject</dt>
              <dd>{effectiveSubject}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{categoryLabel}</dd>
            </div>
          </dl>

          <pre className="support-draft" aria-label="Email draft body">
            {draftBody}
          </pre>

          <div className="support-actions">
            <button type="button" className="btn" onClick={openDraft}>
              Open email draft
            </button>
            <button type="button" className="btn-outline" onClick={() => void copyDraft()}>
              {copyState === 'copied' ? 'Copied' : 'Copy draft'}
            </button>
          </div>
          <p className="support-notice" role="status" aria-live="polite">
            {notice ||
              'Open the draft in your email app, review it, then send it yourself. No test email is sent by this demo.'}
          </p>
        </aside>
      </div>
    </div>
  );
}
