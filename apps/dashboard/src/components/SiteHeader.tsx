import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DEMO_LINE } from "../lib/config";
import { loadUser } from "../lib/user";
import { MenuIcon, PhoneIcon, XIcon } from "./Icons";
import { Logo } from "./Logo";

const NAV = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#pricing", label: "Pricing" },
  { href: "#stories", label: "Stories" },
  { href: "#contact", label: "Contact" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const signedIn = loadUser() !== null;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="site-header">
      <div className="container site-header__brand">
        <div className="site-header__side">
          {DEMO_LINE ? (
            <a
              className="site-header__line text-link"
              href={`tel:${DEMO_LINE.replace(/[^\d+]/g, "")}`}
            >
              <PhoneIcon size={18} />
              <span>
                Demo line <span className="num">{DEMO_LINE}</span>
              </span>
            </a>
          ) : (
            <span className="site-header__line muted">
              <PhoneIcon size={18} />
              <span>Demo line opens soon</span>
            </span>
          )}
        </div>
        <Logo />
        <div className="site-header__side site-header__side--end">
          <Link className="text-link site-header__signin" to={signedIn ? "/dashboard" : "/setup"}>
            {signedIn ? "Dashboard" : "Sign in"}
          </Link>
          <Link className="btn btn--primary btn--small" to="/setup">
            Set up a phone
          </Link>
          <button
            type="button"
            className="site-header__menu btn btn--secondary btn--small"
            aria-expanded={open}
            aria-controls="site-nav"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <XIcon size={16} /> : <MenuIcon size={16} />}
            <span>Menu</span>
          </button>
        </div>
      </div>
      <nav id="site-nav" className="site-nav" data-open={open} aria-label="Main">
        <ul className="container site-nav__list">
          {NAV.map((item) => (
            <li key={item.href}>
              <a href={item.href} onClick={() => setOpen(false)}>
                {item.label}
              </a>
            </li>
          ))}
          <li className="site-nav__extra">
            <Link to={signedIn ? "/dashboard" : "/setup"} onClick={() => setOpen(false)}>
              {signedIn ? "Dashboard" : "Sign in"}
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
