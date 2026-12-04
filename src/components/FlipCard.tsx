import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useState, useEffect, useCallback } from "react";
import type { Card as CardType } from "@/services/deckService";
import { RotateCw } from "lucide-react";

interface FlipCardProps {
  card: CardType;
  onAnswer?: (correct: boolean, quality?: number) => void;
  showAnswerButtons?: boolean;
  isProcessing?: boolean;
}

const SM2_BUTTONS = [
  { quality: 1, correct: false, label: "Again", hint: "1d", key: "1", cls: "border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10" },
  { quality: 3, correct: true, label: "Hard", hint: "Review soon", key: "2", cls: "border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10" },
  { quality: 4, correct: true, label: "Good", hint: "Normal", key: "3", cls: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10" },
  { quality: 5, correct: true, label: "Easy", hint: "Longer", key: "4", cls: "border-teal-500/40 text-teal-600 dark:text-teal-400 hover:bg-teal-500/10" },
];

export const FlipCard = ({
  card,
  onAnswer,
  showAnswerButtons = false,
  isProcessing = false,
}: FlipCardProps) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const [buttonClicked, setButtonClicked] = useState(false);

  useEffect(() => {
    setIsFlipped(false);
    setButtonClicked(false);
  }, [card.id]);

  const handleRate = useCallback(
    (correct: boolean, quality: number) => {
      if (buttonClicked || isProcessing) return;
      setButtonClicked(true);
      onAnswer?.(correct, quality);
    },
    [buttonClicked, isProcessing, onAnswer]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsFlipped((v) => !v);
      } else if (showAnswerButtons && isFlipped && !buttonClicked && !isProcessing) {
        const match = SM2_BUTTONS.find((b) => b.key === e.key);
        if (match) {
          e.preventDefault();
          handleRate(match.correct, match.quality);
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showAnswerButtons, isFlipped, buttonClicked, isProcessing, handleRate]);

  return (
    <div className="w-full max-w-2xl mx-auto space-y-5">
      <div
        className="flip-card w-full cursor-pointer select-none"
        onClick={() => !buttonClicked && setIsFlipped((v) => !v)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            setIsFlipped((v) => !v);
          }
        }}
        aria-label={isFlipped ? "Flip to see question" : "Flip to see answer"}
      >
        <div className={`flip-card-inner ${isFlipped ? "flipped" : ""}`}>
          {/* Front */}
          <Card className="flip-card-front gradient-card shadow-card border border-border p-6 sm:p-8 flex flex-col items-center justify-center">
            <div className="text-center w-full max-w-xl space-y-4">
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <Badge variant="secondary" className="font-mono text-xs">
                  Question
                </Badge>
                {card.tags && card.tags.slice(0, 2).map((t) => (
                  <Badge key={t} variant="outline" className="text-[11px]">
                    {t}
                  </Badge>
                ))}
              </div>
              <h3 className="text-lg sm:text-2xl font-semibold leading-relaxed overflow-wrap-anywhere">
                {card.question}
              </h3>
              <p className="text-muted-foreground text-xs sm:text-sm inline-flex items-center gap-1.5 pt-2">
                <RotateCw className="w-3.5 h-3.5" />
                Click or press <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[11px]">Space</kbd> to flip
              </p>
            </div>
          </Card>

          {/* Back */}
          <Card className="flip-card-back gradient-primary shadow-card-hover p-6 sm:p-8 flex flex-col items-center justify-center text-white">
            <div className="text-center w-full max-w-xl space-y-4">
              <Badge className="bg-white/20 text-white border-0 font-mono text-xs">
                Answer
              </Badge>
              <p className="text-lg sm:text-2xl font-semibold leading-relaxed overflow-wrap-anywhere">
                {card.answer}
              </p>
              {card.explanation && (
                <p className="text-xs sm:text-sm text-white/90 bg-black/15 rounded-xl px-4 py-3 leading-relaxed">
                  {card.explanation}
                </p>
              )}
              <p className="text-white/75 text-xs pt-1">
                Tap card to flip back
              </p>
            </div>
          </Card>
        </div>
      </div>

      {showAnswerButtons && isFlipped && !buttonClicked && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {SM2_BUTTONS.map((btn) => (
            <Button
              key={btn.label}
              type="button"
              variant="outline"
              disabled={buttonClicked || isProcessing}
              onClick={(e) => {
                e.stopPropagation();
                handleRate(btn.correct, btn.quality);
              }}
              className={`h-auto py-2.5 px-3 flex flex-col items-center gap-0.5 rounded-xl transition-smooth ${btn.cls}`}
            >
              <span className="font-semibold text-sm flex items-center gap-1.5">
                {btn.label}
                <kbd className="hidden sm:inline font-mono text-[10px] opacity-70">[{btn.key}]</kbd>
              </span>
              <span className="text-[11px] opacity-75">{btn.hint}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
};
