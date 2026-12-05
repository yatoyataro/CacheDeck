import { useEffect, useState } from "react";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, Loader2 } from "lucide-react";

interface ProgressBarProps {
  isProcessing: boolean;
  progress: number;
  message: string;
}

const STAGES = [
  { label: "Upload & extract text", threshold: 25 },
  { label: "Generate study cards with NVIDIA NIM", threshold: 55 },
  { label: "Save & index deck", threshold: 90 },
];

export const ProgressBar = ({ isProcessing, progress, message }: ProgressBarProps) => {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!isProcessing) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isProcessing]);

  if (!isProcessing) return null;

  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, "0");

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div className="bg-card border border-border p-6 sm:p-8 rounded-2xl shadow-xl max-w-md w-full space-y-5 animate-card-enter">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-semibold leading-snug">{message}</h3>
              <p className="text-xs text-muted-foreground font-mono mt-0.5 tabular-nums">
                Elapsed {mins}:{secs}
              </p>
            </div>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-full">
          <Progress value={Math.max(progress, 12)} className="h-2.5" />
          <div className="absolute inset-0 skeleton-shimmer pointer-events-none" />
        </div>

        <ul className="space-y-2 text-xs">
          {STAGES.map((stage, i) => {
            const done = progress >= (STAGES[i + 1]?.threshold ?? 100);
            const active = !done && progress >= stage.threshold;
            return (
              <li
                key={stage.label}
                className={`flex items-center gap-2 ${
                  done
                    ? "text-emerald-600 dark:text-emerald-400 font-medium"
                    : active
                      ? "text-foreground font-medium"
                      : "text-muted-foreground"
                }`}
              >
                {done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : active ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                ) : (
                  <span className="w-3.5 h-3.5 rounded-full border border-border inline-block shrink-0" />
                )}
                <span>{stage.label}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
