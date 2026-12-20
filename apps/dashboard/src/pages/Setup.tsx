import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Field } from "../components/Field";
import { BackIcon, CheckIcon } from "../components/Icons";
import { Logo } from "../components/Logo";
import {
  COUNTRIES,
  accountStepSchema,
  buildUser,
  fieldErrors,
  hashPin,
  loadUser,
  maskPhone,
  placeStepSchema,
  planFrom,
  safetyStepSchema,
  saveUser,
  type AccountStep,
  type CountryCode,
  type FieldErrors,
  type PlaceStep,
  type Plan,
} from "../lib/user";

const STEPS = ["You", "Your place", "Safety"] as const;

const PLAN_OPTIONS: { id: Plan; label: string }[] = [
  { id: "try", label: "Try" },
  { id: "personal", label: "Personal" },
  { id: "family", label: "Family" },
  { id: "community", label: "Community" },
];

interface Draft {
  name: string;
  country: CountryCode;
  national: string;
  language: "hi" | "en";
  city: string;
  area: string;
  contactName: string;
  contactRelation: string;
  contactCountry: CountryCode;
  contactNational: string;
  pin: string;
}

const EMPTY: Draft = {
  name: "",
  country: "IN",
  national: "",
  language: "hi",
  city: "",
  area: "",
  contactName: "",
  contactRelation: "",
  contactCountry: "IN",
  contactNational: "",
  pin: "",
};

function CountryPicker({
  name,
  value,
  onChange,
  label,
}: {
  name: string;
  value: CountryCode;
  onChange: (code: CountryCode) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {COUNTRIES.map((country) => (
        <label key={country.code} title={country.label}>
          <input
            type="radio"
            name={name}
            value={country.code}
            checked={value === country.code}
            onChange={() => onChange(country.code)}
          />
          <span className="num">{country.dial}</span>
          <span className="visually-hidden"> {country.label}</span>
        </label>
      ))}
    </div>
  );
}

export function Setup() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const existing = loadUser();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [plan, setPlan] = useState<Plan>(planFrom(params.get("plan")));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [account, setAccount] = useState<AccountStep | null>(null);
  const [place, setPlace] = useState<PlaceStep | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = "Set up a phone · Klikn";
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    const errorKey =
      key === "national" ? "phone" : key === "contactNational" ? "contactPhone" : key;
    setErrors((current) => {
      if (!(errorKey in current)) return current;
      const rest = { ...current };
      delete rest[errorKey];
      return rest;
    });
  };

  const focusFirstError = (next: FieldErrors) => {
    const first = Object.keys(next)[0];
    const target =
      first === "phone" ? "national" : first === "contactPhone" ? "contactNational" : first;
    window.requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>(`[name="${target}"]`)?.focus(),
    );
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (step === 0) {
      const parsed = accountStepSchema.safeParse({
        name: draft.name,
        phone: { country: draft.country, national: draft.national },
        language: draft.language,
      });
      if (!parsed.success) {
        const next = fieldErrors(parsed.error);
        setErrors(next);
        focusFirstError(next);
        return;
      }
      setAccount(parsed.data);
    } else if (step === 1) {
      const parsed = placeStepSchema.safeParse({ city: draft.city, area: draft.area });
      if (!parsed.success) {
        const next = fieldErrors(parsed.error);
        setErrors(next);
        focusFirstError(next);
        return;
      }
      setPlace(parsed.data);
    } else {
      const parsed = safetyStepSchema.safeParse({
        contactName: draft.contactName,
        contactRelation: draft.contactRelation,
        contactPhone: { country: draft.contactCountry, national: draft.contactNational },
        pin: draft.pin,
      });
      if (!parsed.success || !account || !place) {
        const next = parsed.success
          ? { form: "Go back and check the earlier steps." }
          : fieldErrors(parsed.error);
        setErrors(next);
        focusFirstError(next);
        return;
      }
      if (parsed.data.contactPhone === account.phone) {
        const next = {
          contactPhone: "Use someone else's number, not the phone you are setting up.",
        };
        setErrors(next);
        focusFirstError(next);
        return;
      }
      setSaving(true);
      const pinHash = parsed.data.pin ? await hashPin(parsed.data.pin, account.phone) : null;
      saveUser(buildUser(account, place, parsed.data, pinHash, plan));
      navigate("/dashboard", { state: { welcome: true } });
      return;
    }
    setErrors({});
    setStep((value) => value + 1);
  };

  const greetName = draft.name.trim();
  const previewPhone = (() => {
    const dial = COUNTRIES.find((c) => c.code === draft.country)?.dial ?? "";
    const digits = draft.national.replace(/\D/g, "");
    return digits.length >= 6 ? maskPhone(`${dial}${digits}`) : null;
  })();

  return (
    <div className="setup">
      <a className="skip-link" href="#setup-form">
        Skip to the form
      </a>
      <header className="app-bar">
        <div className="container app-bar__inner">
          <Logo />
          <Link to="/" className="text-link app-bar__back">
            <BackIcon size={16} /> Back to home
          </Link>
        </div>
      </header>

      <main className="band setup__band">
        <div className="container setup__grid">
          <div className="setup__main">
            <p className="eyebrow">Set up a phone</p>
            <h1 className="h2 setup__title" ref={headingRef} tabIndex={-1}>
              {step === 0 && "Who will be calling Klikn?"}
              {step === 1 && "Where do they usually start from?"}
              {step === 2 && "Who should Klikn call in an emergency?"}
            </h1>

            <ol className="stepper" aria-label="Setup progress">
              {STEPS.map((label, index) => (
                <li
                  key={label}
                  className="stepper__item"
                  data-state={index < step ? "done" : index === step ? "current" : "todo"}
                  aria-current={index === step ? "step" : undefined}
                >
                  <span className="stepper__dot num">
                    {index < step ? <CheckIcon size={14} /> : index + 1}
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ol>

            {existing && step === 0 && (
              <p className="setup__notice">
                {existing.name}'s phone is already set up on this device.{" "}
                <Link to="/dashboard">Open the dashboard</Link> or continue to replace it.
              </p>
            )}

            <form
              id="setup-form"
              ref={formRef}
              className="setup__form"
              noValidate
              onSubmit={onSubmit}
            >
              {step === 0 && (
                <>
                  <Field label="Name" hint="Klikn greets them by this name." error={errors.name}>
                    {(props) => (
                      <input
                        {...props}
                        className="input"
                        name="name"
                        autoComplete="name"
                        value={draft.name}
                        onChange={(e) => set("name", e.target.value)}
                        placeholder="Kamla Devi"
                      />
                    )}
                  </Field>
                  <Field
                    label="Phone number that will call"
                    hint="Klikn recognises this number when it rings."
                    error={errors.phone}
                  >
                    {(props) => (
                      <div className="input-group">
                        <CountryPicker
                          name="country"
                          label="Country code"
                          value={draft.country}
                          onChange={(code) => set("country", code)}
                        />
                        <input
                          {...props}
                          className="input num"
                          name="national"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          value={draft.national}
                          onChange={(e) => set("national", e.target.value)}
                          placeholder={draft.country === "IN" ? "98765 43210" : "(201) 555-0123"}
                        />
                      </div>
                    )}
                  </Field>
                  <fieldset className="setup__fieldset">
                    <legend className="field__label">Language Klikn speaks first</legend>
                    <div className="segmented" role="radiogroup" aria-label="Language">
                      <label>
                        <input
                          type="radio"
                          name="language"
                          checked={draft.language === "hi"}
                          onChange={() => set("language", "hi")}
                        />
                        <span lang="hi">हिंदी</span>
                      </label>
                      <label>
                        <input
                          type="radio"
                          name="language"
                          checked={draft.language === "en"}
                          onChange={() => set("language", "en")}
                        />
                        English
                      </label>
                    </div>
                  </fieldset>
                  <fieldset className="setup__fieldset">
                    <legend className="field__label">Plan</legend>
                    <div className="segmented segmented--wrap" role="radiogroup" aria-label="Plan">
                      {PLAN_OPTIONS.map((option) => (
                        <label key={option.id}>
                          <input
                            type="radio"
                            name="plan"
                            checked={plan === option.id}
                            onChange={() => setPlan(option.id)}
                          />
                          {option.label}
                        </label>
                      ))}
                    </div>
                    <p className="field__hint">Example pilot plans. Nothing is charged.</p>
                  </fieldset>
                </>
              )}

              {step === 1 && (
                <>
                  <Field label="City or town" error={errors.city}>
                    {(props) => (
                      <input
                        {...props}
                        className="input"
                        name="city"
                        autoComplete="address-level2"
                        value={draft.city}
                        onChange={(e) => set("city", e.target.value)}
                        placeholder="Jaipur"
                      />
                    )}
                  </Field>
                  <Field
                    label="Area or a landmark near home"
                    hint="Directions start here when they don't say where they are."
                    error={errors.area}
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="input"
                        name="area"
                        value={draft.area}
                        onChange={(e) => set("area", e.target.value)}
                        placeholder="Malviya Nagar, near the Shiv temple"
                      />
                    )}
                  </Field>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="setup__row">
                    <Field label="Contact's name" error={errors.contactName}>
                      {(props) => (
                        <input
                          {...props}
                          className="input"
                          name="contactName"
                          value={draft.contactName}
                          onChange={(e) => set("contactName", e.target.value)}
                          placeholder="Sunita"
                        />
                      )}
                    </Field>
                    <Field label="Relation" error={errors.contactRelation}>
                      {(props) => (
                        <input
                          {...props}
                          className="input"
                          name="contactRelation"
                          value={draft.contactRelation}
                          onChange={(e) => set("contactRelation", e.target.value)}
                          placeholder="Daughter"
                        />
                      )}
                    </Field>
                  </div>
                  <Field label="Contact's phone number" error={errors.contactPhone}>
                    {(props) => (
                      <div className="input-group">
                        <CountryPicker
                          name="contactCountry"
                          label="Contact's country code"
                          value={draft.contactCountry}
                          onChange={(code) => set("contactCountry", code)}
                        />
                        <input
                          {...props}
                          className="input num"
                          name="contactNational"
                          type="tel"
                          inputMode="tel"
                          value={draft.contactNational}
                          onChange={(e) => set("contactNational", e.target.value)}
                          placeholder="98123 45678"
                        />
                      </div>
                    )}
                  </Field>
                  <Field
                    label="Emergency PIN (optional)"
                    hint="4 digits. Klikn asks for it before calling your emergency contact. Stored only as a hash."
                    error={errors.pin}
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="input num setup__pin"
                        name="pin"
                        type="password"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={4}
                        value={draft.pin}
                        onChange={(e) => set("pin", e.target.value.replace(/\D/g, ""))}
                        placeholder="••••"
                      />
                    )}
                  </Field>
                  {errors.form && <p className="field__error">{errors.form}</p>}
                </>
              )}

              <div className="setup__actions">
                {step > 0 && (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => {
                      setErrors({});
                      setStep((value) => value - 1);
                    }}
                  >
                    Back
                  </button>
                )}
                <button type="submit" className="btn btn--primary btn--large" disabled={saving}>
                  {saving && <span className="spinner" aria-hidden="true" />}
                  {step < 2 ? "Continue" : saving ? "Creating" : "Create the user"}
                </button>
                <span className="setup__count muted num">Step {step + 1} of 3</span>
              </div>
            </form>
          </div>

          <aside className="preview" aria-label="What Klikn will say">
            <p className="preview__label">
              <span className="live-dot" aria-hidden="true" /> What Klikn will say
            </p>
            {draft.language === "hi" ? (
              <div className="preview__lines" lang="hi">
                <p className="preview__line">
                  नमस्ते {greetName ? `${greetName} जी` : "जी"}, मैं क्लिक्न हूँ।
                </p>
                <p className="preview__line">
                  मैं रास्ता बता सकती हूँ और{draft.city.trim() ? ` ${draft.city.trim()} में` : ""} दुकानें ढूँढ
                  सकती हूँ।
                </p>
                <p className="preview__line preview__line--soft">दोहराने के लिए 9 दबाइए।</p>
              </div>
            ) : (
              <div className="preview__lines">
                <p className="preview__line">Hello {greetName || "there"}, I'm Klikn.</p>
                <p className="preview__line">
                  I can find the way and shops{draft.city.trim() ? ` in ${draft.city.trim()}` : ""}{" "}
                  for you.
                </p>
                <p className="preview__line preview__line--soft">Press 9 to repeat.</p>
              </div>
            )}
            <dl className="preview__facts">
              <div>
                <dt>Calling from</dt>
                <dd className="num">{previewPhone ?? "Not set yet"}</dd>
              </div>
              <div>
                <dt>Starts from</dt>
                <dd>{draft.area.trim() || "Not set yet"}</dd>
              </div>
              <div>
                <dt>Emergency</dt>
                <dd>
                  {draft.contactName.trim()
                    ? `${draft.contactName.trim()}${draft.contactRelation.trim() ? `, ${draft.contactRelation.trim()}` : ""}`
                    : "Press 0 for 112"}
                </dd>
              </div>
            </dl>
            <p className="preview__note">
              Klikn speaks as a woman in Hindi, so its verbs use feminine forms.
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}
