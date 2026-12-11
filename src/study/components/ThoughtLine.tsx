import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Sparkles, X } from 'lucide-react';
import './ThoughtLine.css';

export interface ThoughtStep {
  label: string;
  detail?: string;
  status?: 'wait' | 'run' | 'ok' | 'warn' | 'err';
}

interface ThoughtLineProps {
  label?: string;
  doneLabel?: string;
  errorLabel?: string;
  working?: boolean;
  failed?: boolean;
  steps?: ThoughtStep[];
  collapsible?: boolean;
  collapseOnSettle?: boolean;
  showTimer?: boolean;
  className?: string;
  children?: ReactNode;
}

const fmtSeconds = (ds: number) =>
  ds < 600
    ? `${(ds / 10).toFixed(1)} ث`
    : `${Math.floor(ds / 600)} د ${((ds % 600) / 10).toFixed(1)} ث`;

export function ThoughtLine({
  label = 'جاري التفكير والمعالجة…',
  doneLabel = 'اكتملت المعالجة',
  errorLabel = 'تعذّر إتمام المعالجة',
  working = true,
  failed = false,
  steps = [],
  collapsible = true,
  collapseOnSettle = true,
  showTimer = true,
  className = '',
  children,
}: ThoughtLineProps) {
  const [ds, setDs] = useState(0);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (!working || failed) return;
    const id = window.setInterval(() => setDs((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, [working, failed]);

  useEffect(() => {
    if (!working && !failed && collapseOnSettle) {
      const t = window.setTimeout(() => setOpen(false), 350);
      return () => window.clearTimeout(t);
    }
    if (working || failed) setOpen(true);
  }, [working, failed, collapseOnSettle]);

  const hasContent = Boolean(children) || steps.length > 0;
  const canToggle = collapsible && hasContent;
  const activeText = failed ? errorLabel : working ? label : doneLabel;

  return (
    <div className={`thought-line ${className}`}>
      <button
        type="button"
        className="thought-line__head"
        data-toggle={canToggle ? 'true' : 'false'}
        onClick={() => canToggle && setOpen((o) => !o)}
        aria-expanded={canToggle ? open : undefined}
      >
        <span className="thought-line__glyph">
          {failed ? (
            <X className="size-4 text-red-600 dark:text-red-400" />
          ) : working ? (
            <motion.span
              animate={{ opacity: [0.55, 1, 0.55], scale: [0.92, 1.08, 0.92] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
              className="inline-flex text-zinc-900 dark:text-white"
            >
              <Sparkles className="size-4" />
            </motion.span>
          ) : (
            <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
          )}
        </span>

        <span className="thought-line__label text-[0.95rem] font-bold text-zinc-900 dark:text-zinc-100" data-shimmer={working && !failed ? 'true' : 'false'}>
          {activeText}
        </span>

        {showTimer && (
          <span className="thought-line__timer text-zinc-500 dark:text-zinc-400">
            {fmtSeconds(ds)}
          </span>
        )}

        {canToggle && (
          <span className="thought-line__chev" data-open={open ? 'true' : 'false'}>
            <ChevronDown className="size-4" />
          </span>
        )}
      </button>

      <AnimatePresence initial={false}>
        {hasContent && open && (
          <motion.div
            key="tl-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
            className="thought-line__body"
          >
            {children ? (
              <div className="pt-3.5">{children}</div>
            ) : (
              <ul className="mt-3 flex flex-col gap-2 border-s-2 border-black/10 dark:border-white/10 ps-3.5 text-start text-[0.8rem]">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-0.5 shrink-0">
                      {s.status === 'ok' ? (
                        <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : s.status === 'err' ? (
                        <X className="size-3.5 text-red-600 dark:text-red-400" />
                      ) : s.status === 'run' ? (
                        <span className="inline-block size-2 rounded-full bg-zinc-900 dark:bg-white animate-pulse mt-1" />
                      ) : (
                        <span className="inline-block size-1.5 rounded-full bg-zinc-400 mt-1.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className={s.status === 'wait' ? 'text-zinc-400 font-medium' : 'text-zinc-800 dark:text-zinc-200 font-semibold'}>
                        {s.label}
                      </div>
                      {s.detail && <div className="text-[0.72rem] text-zinc-500">{s.detail}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
