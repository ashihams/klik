import { useEffect, useRef, useState } from "react";

export interface CallTurn {
  caller: string;
  klikn: string;
  key?: "1" | "2" | "9";
  time: string;
}

export const SAMPLE_CALL: CallTurn[] = [
  {
    caller: "मालवीय नगर में मेडिकल स्टोर?",
    klikn: "दो मिले। पहला 300 मीटर पर है। रास्ता सुनने के लिए 1 दबाइए।",
    time: "0:42",
  },
  {
    caller: "1 दबाया",
    klikn: "सीधे चलिए। 120 मीटर बाद मंदिर से बाएँ मुड़िए। दोहराने के लिए 9 दबाइए।",
    key: "1",
    time: "0:51",
  },
  {
    caller: "मंदिर आ गया।",
    klikn: "अब बाएँ मुड़िए। दुकान दाईं ओर 80 मीटर पर है।",
    time: "2:18",
  },
];

const KEYS = [
  { key: "1", label: "Yes" },
  { key: "2", label: "No" },
  { key: "9", label: "Repeat" },
] as const;

/**
 * A sample call, one turn at a time. At rest it shows the first turn, which is
 * the frame the opening is designed around. `playing` steps through the rest.
 */
export function SampleCall({ playing, onDone }: { playing: boolean; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!playing) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setStep(SAMPLE_CALL.length - 1);
      onDone();
      return;
    }
    setStep(0);
    let current = 0;
    timer.current = window.setInterval(() => {
      current += 1;
      setStep(current);
      if (current >= SAMPLE_CALL.length - 1) {
        window.clearInterval(timer.current);
        onDone();
      }
    }, 2600);
    return () => window.clearInterval(timer.current);
  }, [playing, onDone]);

  const turn = SAMPLE_CALL[step] ?? SAMPLE_CALL[0]!;
  const nextKey = SAMPLE_CALL[step + 1]?.key;

  return (
    <figure className="sample-call" aria-label="Sample call transcript">
      <figcaption className="sample-call__head">
        <span className="live-dot" aria-hidden="true" />
        <span>
          Sample call · <span className="num">{turn.time}</span>
        </span>
        <span className="sample-call__step num" aria-live="polite">
          {step + 1} of {SAMPLE_CALL.length}
        </span>
      </figcaption>
      <div className="sample-call__turn" key={step}>
        <p className="sample-call__caller" lang="hi">
          <span className="visually-hidden">Caller: </span>
          {turn.caller}
        </p>
        <p className="sample-call__reply" lang="hi">
          <span className="visually-hidden">Klikn: </span>
          {turn.klikn}
        </p>
      </div>
      <div className="sample-call__keys" aria-label="Keypad">
        {KEYS.map(({ key, label }) => (
          <span
            key={key}
            className="sample-call__key"
            data-pressed={nextKey === key && playing ? "true" : undefined}
          >
            <span className="num">{key}</span> {label}
          </span>
        ))}
      </div>
      <div className="sample-call__nav">
        <button
          type="button"
          className="sample-call__navbtn"
          onClick={() => setStep((value) => Math.max(0, value - 1))}
          disabled={step === 0 || playing}
        >
          Previous turn
        </button>
        <button
          type="button"
          className="sample-call__navbtn"
          onClick={() => setStep((value) => Math.min(SAMPLE_CALL.length - 1, value + 1))}
          disabled={step === SAMPLE_CALL.length - 1 || playing}
        >
          Next turn
        </button>
      </div>
    </figure>
  );
}
