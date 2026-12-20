import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Field } from "../components/Field";
import {
  CheckIcon,
  GithubIcon,
  MailIcon,
  PhoneIcon,
  WhatsappIcon,
  XIcon,
} from "../components/Icons";
import { SampleCall } from "../components/SampleCall";
import { SiteHeader } from "../components/SiteHeader";
import { CONTACT_EMAIL, DEMO_LINE, REPO_URL } from "../lib/config";
import { fieldErrors, type FieldErrors } from "../lib/user";

const FIGURES = [
  { value: "2", label: "languages, Hindi first" },
  { value: "25", label: "words or fewer a reply" },
  { value: "1 / 2", label: "to confirm any action" },
  { value: "0", label: "for emergency 112" },
];

const GALLERY = [
  {
    src: "/images/gallery-1.jpg",
    alt: "A man at a bus stop listening on a keypad phone",
    caption: "Ask the way from the bus stop",
  },
  {
    src: "/images/gallery-2.jpg",
    alt: "A woman at a pharmacy counter on a keypad phone",
    caption: "Find the nearest medical store",
  },
  {
    src: "/images/gallery-3.jpg",
    alt: "An elderly couple listening to a phone on speaker",
    caption: "Hear your medicine reminder",
  },
  {
    src: "/images/gallery-4.jpg",
    alt: "A young woman walking down a village lane on a call",
    caption: "Walk there one step at a time",
  },
  {
    src: "/images/gallery-5.jpg",
    alt: "Hands pressing the 1 key on a keypad phone",
    caption: "Press 1 to confirm, 2 to cancel",
  },
  {
    src: "/images/gallery-6.jpg",
    alt: "A grandfather laughing on a phone call in a courtyard",
    caption: "Call family by name",
  },
];

const PLANS = [
  {
    id: "try",
    name: "Try",
    blurb: "For a first week",
    price: "₹0",
    period: "7 days",
    features: ["20 minutes", "Directions and places", "Hindi and English"],
    cta: "Start free",
  },
  {
    id: "personal",
    name: "Personal",
    blurb: "One phone, every day",
    price: "₹99",
    period: "a month",
    features: ["150 minutes", "Reminder callbacks", "3 emergency contacts"],
    cta: "Choose Personal",
  },
  {
    id: "family",
    name: "Family",
    blurb: "Most chosen in planning",
    price: "₹249",
    period: "a month",
    features: ["Up to 4 phones", "500 shared minutes", "Family call by name"],
    cta: "Choose Family",
    featured: true,
  },
  {
    id: "community",
    name: "Community",
    blurb: "For an NGO or panchayat",
    price: "₹1,999",
    period: "a month",
    features: ["Up to 50 phones", "Usage reports", "Setup help on site"],
    cta: "Talk to us",
  },
];

const STORIES = [
  {
    name: "Kamla Devi",
    role: "Retired teacher, Jaipur",
    avatar: "/images/avatar-1.jpg",
    quote:
      "I can't read the small screen, but I can talk. I ask for the chemist and Klikn tells me which lane to take, then waits while I walk.",
  },
  {
    name: "Arjun Mehta",
    role: "Set up his father's phone, Pune",
    avatar: "/images/avatar-2.jpg",
    quote:
      "My father won't touch a smartphone. Klikn calls him at eight every morning about his tablets, and the dashboard shows me the reminder went through.",
  },
  {
    name: "Priya Nair",
    role: "Field coordinator, self-help group",
    avatar: "/images/avatar-3.jpg",
    quote:
      "We set up forty phones in one afternoon. Having to press 1 before anything happens is what made the women in our group trust it.",
  },
];

const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name."),
  email: z.email("Enter an email address we can reply to."),
  message: z.string().trim().min(10, "Tell us a little more, at least 10 characters."),
});

function shareText() {
  return encodeURIComponent("Klikn: help in Hindi on any phone, over a normal call.");
}

export function Landing() {
  const [playing, setPlaying] = useState(false);
  const callRef = useRef<HTMLDivElement>(null);
  const stopPlaying = useCallback(() => setPlaying(false), []);

  useEffect(() => {
    document.title = "Klikn: help in Hindi, on any phone";
  }, []);

  const playSample = () => {
    callRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setPlaying(true);
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <section className="hero band--alt" aria-labelledby="hero-title">
          <div className="container hero__intro">
            <h1 id="hero-title" className="display hero__title">
              <span className="nowrap">Help in Hindi,</span>{" "}
              <span className="nowrap">on any phone.</span>
            </h1>
            <p className="hero__lede">
              <span className="hero__lede-line">
                Klikn is a voice assistant you reach with a normal call.
              </span>{" "}
              Ask the way, set a reminder or reach family.{" "}
              <span className="nowrap">No smartphone, no data, no app.</span>
            </p>
            <div className="hero__actions">
              <Link className="btn btn--primary btn--large" to="/setup">
                Set up a phone
              </Link>
              <button
                type="button"
                className="btn btn--secondary btn--large"
                onClick={playSample}
                disabled={playing}
              >
                {playing ? "Playing sample call" : "See a sample call"}
              </button>
            </div>
          </div>

          <div className="hero__media">
            <img
              src="/images/hero.jpg"
              alt="An older woman in a Jaipur market street, smiling as she listens on a keypad phone"
              width={1024}
              height={576}
              fetchPriority="high"
            />
            <div className="container hero__card-slot" ref={callRef}>
              <SampleCall playing={playing} onDone={stopPlaying} />
            </div>
          </div>

          <div className="container hero__proof">
            <p className="hero__caption muted">
              Runs on AWS: Amazon Connect, Lex, Bedrock and Amazon Location.
            </p>
            <dl className="figures">
              {FIGURES.map((figure) => (
                <div key={figure.label} className="figures__item">
                  <dt className="figures__value num">{figure.value}</dt>
                  <dd className="figures__label">{figure.label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="how-it-works" className="band about" aria-labelledby="about-title">
          <div className="container">
            <h2 id="about-title" className="eyebrow">
              How it works
            </h2>
            <p className="about__lead">
              A phone call is the one interface everyone already knows. Klikn answers in Hindi,
              listens to what you need and replies in short, clear sentences.
            </p>
            <div className="about__columns">
              <p>
                Ask for a medical store near Malviya Nagar and Klikn reads back the two closest,
                with how far each one is, then walks you there one step at a time. Tell it a
                landmark you can see and it finds you again. Ask it to remind you about your
                tablets, and it calls you back at that time.
              </p>
              <p>
                Nothing happens on a guess. Before Klikn calls anyone, saves a reminder or reaches
                your emergency contact, it reads the request back and waits for you to press 1 for
                yes or 2 for no. Press 9 to hear anything again, and 0 at any time for emergency
                help on 112.
              </p>
            </div>
          </div>
        </section>

        <section className="band band--alt gallery" aria-labelledby="gallery-title">
          <div className="container">
            <div className="section-head">
              <h2 id="gallery-title" className="h2">
                Made for the phone already in your pocket
              </h2>
              <p className="section-head__note muted">
                Generated images, shown to describe the service.
              </p>
            </div>
            <ul className="gallery__grid">
              {GALLERY.map((item) => (
                <li key={item.src}>
                  <figure className="gallery__item">
                    <img src={item.src} alt={item.alt} width={1024} height={768} loading="lazy" />
                    <figcaption>{item.caption}</figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="pricing" className="band pricing" aria-labelledby="pricing-title">
          <div className="container">
            <div className="section-head">
              <h2 id="pricing-title" className="h2">
                Plans for one phone or fifty
              </h2>
              <p className="section-head__note muted">
                Example pricing for the pilot. Not on sale yet.
              </p>
            </div>
            <ol className="plans">
              {PLANS.map((plan) => (
                <li
                  key={plan.id}
                  className="plan"
                  data-featured={plan.featured ? "true" : undefined}
                >
                  <div className="plan__name">
                    <h3>{plan.name}</h3>
                    <p className="muted">{plan.blurb}</p>
                  </div>
                  <p className="plan__price">
                    <span className="num">{plan.price}</span>
                    <span className="plan__period muted">{plan.period}</span>
                  </p>
                  <ul className="plan__features">
                    {plan.features.map((feature) => (
                      <li key={feature}>
                        <span className="plan__check" aria-hidden="true">
                          <CheckIcon size={14} />
                        </span>
                        {feature}
                      </li>
                    ))}
                  </ul>
                  {plan.id === "community" ? (
                    <a className="btn btn--secondary plan__cta" href="#contact">
                      {plan.cta}
                    </a>
                  ) : (
                    <Link
                      className={`btn ${plan.featured ? "btn--primary" : "btn--secondary"} plan__cta`}
                      to={`/setup?plan=${plan.id}`}
                    >
                      {plan.cta}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="stories" className="band band--alt stories" aria-labelledby="stories-title">
          <div className="container">
            <div className="section-head">
              <h2 id="stories-title" className="h2">
                Who it is for
              </h2>
              <p className="section-head__note muted">
                Illustrative stories. These people are not real customers.
              </p>
            </div>
            <ul className="stories__list">
              {STORIES.map((story) => (
                <li key={story.name} className="story">
                  <div className="story__author">
                    <img src={story.avatar} alt="" width={48} height={48} loading="lazy" />
                    <div>
                      <p className="story__name">{story.name}</p>
                      <p className="story__role muted">{story.role}</p>
                    </div>
                  </div>
                  <blockquote className="story__quote">
                    <p>{story.quote}</p>
                  </blockquote>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <ContactSection />
      </main>
      <SiteFooter />
    </>
  );
}

function ContactSection() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [sentName, setSentName] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = contactSchema.safeParse(data);
    if (!parsed.success) {
      const next = fieldErrors(parsed.error);
      setErrors(next);
      const first = Object.keys(next)[0];
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setErrors({});
    setStatus("sending");
    window.setTimeout(() => {
      setSentName(parsed.data.name);
      setStatus("sent");
      formRef.current?.reset();
    }, 600);
  };

  const channels = [
    {
      icon: <PhoneIcon />,
      title: "Call the demo line",
      body: DEMO_LINE ? (
        <a className="text-link num" href={`tel:${DEMO_LINE.replace(/[^\d+]/g, "")}`}>
          {DEMO_LINE}
        </a>
      ) : (
        "The number opens with the Amazon Connect launch."
      ),
    },
    {
      icon: <MailIcon />,
      title: "Email the team",
      body: CONTACT_EMAIL ? (
        <a className="text-link" href={`mailto:${CONTACT_EMAIL}`}>
          {CONTACT_EMAIL}
        </a>
      ) : (
        "Coming soon. Use GitHub issues for now."
      ),
    },
    {
      icon: <GithubIcon />,
      title: "Read the code",
      body: (
        <a className="text-link" href={REPO_URL} target="_blank" rel="noreferrer">
          github.com/ashihams/klik
        </a>
      ),
    },
  ];

  return (
    <section id="contact" className="band contact" aria-labelledby="contact-title">
      <div className="container contact__grid">
        <div className="contact__intro">
          <h2 id="contact-title" className="h2">
            Bring Klikn to your village, NGO or family
          </h2>
          <p className="muted">
            Tell us who would call and what they need most. We are planning a small pilot in
            Rajasthan and Maharashtra.
          </p>
        </div>

        <form ref={formRef} className="contact__form" noValidate onSubmit={onSubmit}>
          <div className="contact__row">
            <Field label="Name" error={errors.name}>
              {(props) => (
                <input
                  {...props}
                  className="input"
                  name="name"
                  autoComplete="name"
                  placeholder="Your name"
                />
              )}
            </Field>
            <Field label="Email" error={errors.email}>
              {(props) => (
                <input
                  {...props}
                  className="input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              )}
            </Field>
          </div>
          <Field label="Message" error={errors.message}>
            {(props) => (
              <textarea
                {...props}
                className="input"
                name="message"
                placeholder="Who would use Klikn, and where?"
              />
            )}
          </Field>
          <div className="contact__submit">
            <button type="submit" className="btn btn--primary" disabled={status === "sending"}>
              {status === "sending" && <span className="spinner" aria-hidden="true" />}
              {status === "sending" ? "Sending" : "Send message"}
            </button>
            <p className="contact__status" role="status">
              {status === "sent" ? (
                <span className="contact__sent">
                  <CheckIcon size={16} /> Thanks, {sentName}. Sending isn't connected in this demo
                  yet.
                </span>
              ) : (
                <span className="muted">No account needed.</span>
              )}
            </p>
          </div>
        </form>

        <ul className="channels">
          {channels.map((channel) => (
            <li key={channel.title} className="channel">
              <span className="channel__icon">{channel.icon}</span>
              <h3 className="channel__title">{channel.title}</h3>
              <p className="channel__body muted">{channel.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function SiteFooter() {
  const groups = [
    {
      title: "Product",
      links: [
        { label: "How it works", href: "#how-it-works" },
        { label: "Pricing", href: "#pricing" },
        { label: "Stories", href: "#stories" },
      ],
    },
    {
      title: "Get started",
      links: [
        { label: "Set up a phone", to: "/setup" },
        { label: "Dashboard", to: "/dashboard" },
        { label: "Contact", href: "#contact" },
      ],
    },
    {
      title: "Project",
      links: [
        { label: "Source code", href: REPO_URL },
        { label: "Amazon Connect notes", href: `${REPO_URL}/blob/main/docs/CONNECT.md` },
        { label: "Specification", href: `${REPO_URL}/blob/main/docs/SPEC.md` },
      ],
    },
  ];

  return (
    <footer className="site-footer band--alt">
      <div className="container">
        <div className="site-footer__groups">
          {groups.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2 className="site-footer__title">{group.title}</h2>
              <ul>
                {group.links.map((link) => (
                  <li key={link.label}>
                    {"to" in link && link.to ? (
                      <Link to={link.to}>{link.label}</Link>
                    ) : (
                      <a href={link.href}>{link.label}</a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="site-footer__word" aria-hidden="true">
          Klikn
        </p>
        <div className="site-footer__base">
          <p className="muted">© 2026 Klikn. Built for the AWS × WeMakeDevs Winter Hacks.</p>
          <ul className="site-footer__social" aria-label="Share and follow">
            <li>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                <GithubIcon size={18} /> GitHub
              </a>
            </li>
            <li>
              <a href={`https://wa.me/?text=${shareText()}`} target="_blank" rel="noreferrer">
                <WhatsappIcon size={18} /> Share on WhatsApp
              </a>
            </li>
            <li>
              <a
                href={`https://x.com/intent/post?text=${shareText()}`}
                target="_blank"
                rel="noreferrer"
              >
                <XIcon size={14} /> Share on X
              </a>
            </li>
          </ul>
        </div>
        <p className="site-footer__note muted">
          Images are generated. Stories and pricing are illustrative. Dashboard analytics are sample
          data until the live call log is connected.
        </p>
      </div>
    </footer>
  );
}
