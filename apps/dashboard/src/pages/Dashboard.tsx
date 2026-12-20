import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { BellIcon, CheckIcon, PhoneIcon, PinIcon, ShieldIcon } from "../components/Icons";
import { Logo } from "../components/Logo";
import {
  CAPABILITIES,
  CAPABILITY_LABELS,
  formatDuration,
  sampleAnalytics,
  type Analytics,
} from "../lib/analytics";
import { DEMO_LINE } from "../lib/config";
import { clearUser, loadUser, maskPhone, type User } from "../lib/user";

const PLAN_LABELS: Record<User["plan"], string> = {
  try: "Try",
  personal: "Personal",
  family: "Family",
  community: "Community",
};

const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const weekdayFormat = new Intl.DateTimeFormat("en-IN", { weekday: "short" });
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

function CallsChart({ days }: { days: Analytics["days"] }) {
  const max = Math.max(4, ...days.map((day) => day.calls));
  const ticks = [0, Math.ceil(max / 2), max];
  const columns = { "--days": days.length } as CSSProperties;

  return (
    <figure className="chart" style={columns}>
      <div
        className="chart__plot"
        role="img"
        aria-label={`Calls per day for the last ${days.length} days, from ${days[0]?.date} to ${days.at(-1)?.date}`}
      >
        {ticks.map((tick) => (
          <div key={tick} className="chart__grid" style={{ bottom: `${(tick / max) * 100}%` }}>
            <span className="chart__tick num">{tick}</span>
          </div>
        ))}
        <div className="chart__bars">
          {days.map((day, index) => (
            <div
              key={day.date}
              className={index === days.length - 1 ? "chart__bar chart__bar--today" : "chart__bar"}
              style={{ height: `${Math.max(1, (day.calls / max) * 100)}%` }}
              title={`${dayFormat.format(new Date(day.date))}: ${day.calls} calls, ${day.minutes} min`}
            />
          ))}
        </div>
      </div>
      <div className="chart__labels" aria-hidden="true">
        {days.map((day, index) => {
          const isToday = index === days.length - 1;
          return (
            <span key={day.date}>
              {isToday ? "Today" : index % 2 === 1 ? weekdayFormat.format(new Date(day.date)) : ""}
            </span>
          );
        })}
      </div>
      <table className="visually-hidden">
        <caption>Calls per day</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Calls</th>
            <th scope="col">Minutes</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <td>{day.date}</td>
              <td>{day.calls}</td>
              <td>{day.minutes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function DeleteUser({ onDelete }: { onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        className="btn btn--secondary btn--small"
        onClick={() => setAsking(true)}
      >
        Remove this user
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label="Confirm removal">
      <p>Remove the user from this device? Like on a call: 1 to confirm, 2 to keep.</p>
      <div className="confirm__actions">
        <button type="button" className="btn btn--primary btn--small" onClick={onDelete}>
          1 · Remove
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--small"
          onClick={() => setAsking(false)}
          autoFocus
        >
          2 · Keep
        </button>
      </div>
    </div>
  );
}

export function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState<User | null>(() => loadUser());
  const welcome = (location.state as { welcome?: boolean } | null)?.welcome === true;
  const analytics = useMemo(() => (user ? sampleAnalytics(user) : null), [user]);

  useEffect(() => {
    document.title = "Dashboard · Klikn";
  }, []);

  if (!user || !analytics) {
    return <Navigate to="/setup" replace />;
  }

  const removeUser = () => {
    clearUser();
    setUser(null);
    navigate("/", { replace: true });
  };

  const usedShare = Math.min(1, analytics.totals.minutes / analytics.planMinutes);
  const capabilityMax = Math.max(1, ...CAPABILITIES.map((c) => analytics.byCapability[c]));
  const firstName = user.name.split(" ")[0] ?? user.name;

  return (
    <div className="dash">
      <a className="skip-link" href="#dash-main">
        Skip to content
      </a>
      <header className="app-bar">
        <div className="container app-bar__inner">
          <Logo />
          <div className="app-bar__user">
            <span className="app-bar__avatar" aria-hidden="true">
              {firstName.slice(0, 1).toUpperCase()}
            </span>
            <span className="app-bar__name">{user.name}</span>
            <Link className="btn btn--secondary btn--small" to="/">
              Back to site
            </Link>
          </div>
        </div>
      </header>

      <main id="dash-main">
        <section className="dash__head">
          <div className="container">
            {welcome && (
              <p className="dash__welcome" role="status">
                <CheckIcon size={16} /> {user.name} is set up. Klikn will recognise{" "}
                {maskPhone(user.phone)} when it calls.
              </p>
            )}
            <div className="dash__title-row">
              <div>
                <p className="eyebrow">Dashboard</p>
                <h1 className="h2 dash__title">
                  {user.language === "hi" ? (
                    <>
                      <span lang="hi">नमस्ते</span>, {firstName}
                    </>
                  ) : (
                    <>Hello, {firstName}</>
                  )}
                </h1>
                <p className="dash__meta muted">
                  <span className="num">{maskPhone(user.phone)}</span> ·{" "}
                  {user.language === "hi" ? "Hindi" : "English"} · {PLAN_LABELS[user.plan]} plan
                </p>
              </div>
              <div className="dash__sample">
                <span className="badge">
                  <span className="live-dot" aria-hidden="true" /> Sample data
                </span>
                <p className="muted">
                  Figures below are generated for this preview until the live call log is connected.
                </p>
              </div>
            </div>

            <dl className="kpis">
              <div className="kpi">
                <dt>Calls, last 14 days</dt>
                <dd className="num">{analytics.totals.calls}</dd>
              </div>
              <div className="kpi">
                <dt>Minutes used</dt>
                <dd className="num">
                  {analytics.totals.minutes}
                  <span className="kpi__of">
                    {" "}
                    of {analytics.planMinutes.toLocaleString("en-IN")}
                  </span>
                </dd>
                <div
                  className="meter"
                  role="meter"
                  aria-label="Plan minutes used"
                  aria-valuemin={0}
                  aria-valuemax={analytics.planMinutes}
                  aria-valuenow={analytics.totals.minutes}
                >
                  <span
                    style={{ width: `${usedShare * 100}%` }}
                    data-high={usedShare > 0.85 ? "true" : undefined}
                  />
                </div>
              </div>
              <div className="kpi">
                <dt>Reminders answered</dt>
                <dd className="num">{Math.round(analytics.reminders.successRate * 100)}%</dd>
                <p className="kpi__note muted num">
                  {analytics.reminders.delivered} answered · {analytics.reminders.missed} missed
                </p>
              </div>
              <div className="kpi">
                <dt>Average call</dt>
                <dd className="num">{formatDuration(analytics.totals.avgCallSec)}</dd>
                <p className="kpi__note muted">minutes : seconds</p>
              </div>
            </dl>
          </div>
        </section>

        <section className="band--alt dash__body">
          <div className="container dash__grid">
            <div className="dash__main">
              <article className="panel">
                <header className="panel__head">
                  <h2>Calls per day</h2>
                  <p className="muted">Last 14 days</p>
                </header>
                <CallsChart days={analytics.days} />
              </article>

              <article className="panel">
                <header className="panel__head">
                  <h2>What they ask for</h2>
                  <p className="muted num">{analytics.totals.calls} requests</p>
                </header>
                <ul className="breakdown">
                  {CAPABILITIES.map((capability) => (
                    <li key={capability}>
                      <span className="breakdown__label">{CAPABILITY_LABELS[capability]}</span>
                      <span className="breakdown__track" aria-hidden="true">
                        <span
                          style={{
                            width: `${(analytics.byCapability[capability] / capabilityMax) * 100}%`,
                          }}
                        />
                      </span>
                      <span className="breakdown__value num">
                        {analytics.byCapability[capability]}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="panel">
                <header className="panel__head">
                  <h2>Recent calls</h2>
                  <p className="muted">Numbers are masked</p>
                </header>
                <div
                  className="table-wrap"
                  tabIndex={0}
                  role="region"
                  aria-label="Recent calls, scrolls sideways"
                >
                  <table className="calls">
                    <thead>
                      <tr>
                        <th scope="col">When</th>
                        <th scope="col">Request</th>
                        <th scope="col">Direction</th>
                        <th scope="col" className="calls__num">
                          Length
                        </th>
                        <th scope="col">Outcome</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.recent.map((call) => (
                        <tr key={call.id}>
                          <td className="num">{timeFormat.format(new Date(call.at))}</td>
                          <td>{CAPABILITY_LABELS[call.capability]}</td>
                          <td>{call.direction === "inbound" ? "They called" : "Klikn called"}</td>
                          <td className="calls__num num">{formatDuration(call.durationSec)}</td>
                          <td>
                            <span className="status" data-status={call.outcome}>
                              {call.outcome}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            </div>

            <aside className="dash__side">
              <article className="panel panel--inverse">
                <h2 className="panel__title">
                  <PhoneIcon size={18} /> How {firstName} calls
                </h2>
                <p>
                  Dial{" "}
                  {DEMO_LINE ? <span className="num nowrap">{DEMO_LINE}</span> : "the Klikn line"}{" "}
                  from <span className="num nowrap">{maskPhone(user.phone)}</span>. Klikn greets
                  them by name.
                </p>
                <ul className="keys">
                  <li>
                    <kbd>1</kbd> yes
                  </li>
                  <li>
                    <kbd>2</kbd> no
                  </li>
                  <li>
                    <kbd>9</kbd> repeat
                  </li>
                  <li>
                    <kbd>0</kbd> emergency 112
                  </li>
                </ul>
              </article>

              <article className="panel">
                <h2 className="panel__title">
                  <BellIcon size={18} /> Upcoming reminders
                </h2>
                <ul className="reminders">
                  {analytics.reminders.upcoming.map((reminder) => (
                    <li key={reminder.id}>
                      <span lang={user.language === "hi" ? "hi" : undefined}>{reminder.text}</span>
                      <span className="muted num">{timeFormat.format(new Date(reminder.at))}</span>
                    </li>
                  ))}
                </ul>
                <p className="panel__foot muted">
                  Created on a call, after they press 1 to confirm.
                </p>
              </article>

              <article className="panel">
                <h2 className="panel__title">
                  <PinIcon size={18} /> Profile
                </h2>
                <dl className="facts">
                  <div>
                    <dt>Name</dt>
                    <dd>{user.name}</dd>
                  </div>
                  <div>
                    <dt>Phone</dt>
                    <dd className="num">{maskPhone(user.phone)}</dd>
                  </div>
                  <div>
                    <dt>City</dt>
                    <dd>{user.city}</dd>
                  </div>
                  <div>
                    <dt>Starts from</dt>
                    <dd>{user.area}</dd>
                  </div>
                </dl>
              </article>

              <article className="panel">
                <h2 className="panel__title">
                  <ShieldIcon size={18} /> Safety
                </h2>
                <dl className="facts">
                  <div>
                    <dt>Emergency contact</dt>
                    <dd>
                      {user.emergencyContact.name}, {user.emergencyContact.relation}
                    </dd>
                  </div>
                  <div>
                    <dt>Their number</dt>
                    <dd className="num">{maskPhone(user.emergencyContact.phone)}</dd>
                  </div>
                  <div>
                    <dt>PIN</dt>
                    <dd>{user.pinHash ? "Set" : "Not set"}</dd>
                  </div>
                </dl>
                <div className="panel__actions">
                  <Link className="btn btn--secondary btn--small" to="/setup">
                    Edit setup
                  </Link>
                  <DeleteUser onDelete={removeUser} />
                </div>
              </article>
            </aside>
          </div>
        </section>
      </main>
    </div>
  );
}
