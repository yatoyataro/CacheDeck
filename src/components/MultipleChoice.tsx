import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useState, useEffect, useCallback } from "react";
import type { Card as CardType } from "@/services/deckService";
import { CheckCircle2, XCircle, ArrowRight, Lightbulb } from "lucide-react";

interface MultipleChoiceProps {
  card: CardType;
  onAnswer: (correct: boolean, selectedIndex?: number) => void;
  isProcessing?: boolean;
  isLastCard?: boolean;
  onResultStateChange?: (showingResult: boolean) => void;
}

interface RippleState {
  index: number;
  xPct: number;
  yPct: number;
}

export const MultipleChoice = ({
  card,
  onAnswer,
  isProcessing = false,
  isLastCard = false,
  onResultStateChange,
}: MultipleChoiceProps) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [hasAnswered, setHasAnswered] = useState(false);
  const [ripple, setRipple] = useState<RippleState | null>(null);

  const options = card.options || [];
  const correctIndex =
    typeof card.correct_option_index === "number" &&
    card.correct_option_index >= 0 &&
    card.correct_option_index < options.length
      ? card.correct_option_index
      : Math.max(
          0,
          options.findIndex((o) => o.trim().toLowerCase() === card.answer.trim().toLowerCase())
        );

  useEffect(() => {
    setSelectedIndex(null);
    setShowResult(false);
    setHasAnswered(false);
    setRipple(null);
    onResultStateChange?.(false);
  }, [card.id, onResultStateChange]);

  const handleOptionClick = useCallback(
    (index: number, e?: React.MouseEvent<HTMLButtonElement>) => {
      if (showResult || hasAnswered) return;

      let xPct = 50;
      let yPct = 50;
      if (e) {
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          xPct = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
          yPct = Math.max(5, Math.min(95, ((e.clientY - rect.top) / rect.height) * 100));
        }
      }

      setRipple({ index, xPct, yPct });
      setSelectedIndex(index);
      setShowResult(true);
      onResultStateChange?.(true);
    },
    [showResult, hasAnswered, onResultStateChange]
  );

  const handleNext = useCallback(() => {
    if (hasAnswered || isProcessing || selectedIndex === null) return;
    setHasAnswered(true);
    onAnswer(selectedIndex === correctIndex, selectedIndex);
  }, [hasAnswered, isProcessing, selectedIndex, correctIndex, onAnswer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.closest('[role="dialog"], [role="alertdialog"]'))
      ) {
        return;
      }

      if (!showResult) {
        const num = Number(e.key);
        if (num >= 1 && num <= options.length) {
          e.preventDefault();
          handleOptionClick(num - 1);
        }
      } else if (e.key === "Enter" && !hasAnswered && !isProcessing) {
        // Let focused unrelated buttons (like Previous or Flag Card) handle their own Enter click
        if (target && (target.tagName === "BUTTON" || target.tagName === "A")) {
          if (!target.closest("[data-mc-next-cta]")) return;
        }
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showResult, options.length, hasAnswered, isProcessing, handleOptionClick, handleNext]);

  const getOptionClass = (index: number) => {
    if (!showResult) {
      return "bg-card/85 text-foreground hover:border-primary/60 hover:bg-primary/10 dark:hover:bg-primary/15 hover:text-foreground hover:-translate-y-0.5 active:scale-[0.985]";
    }
    if (index === correctIndex) {
      return "border-emerald-500 bg-emerald-500/15 text-foreground disabled:opacity-100 animate-mc-correct";
    }
    if (index === selectedIndex && index !== correctIndex) {
      return "border-rose-500 bg-rose-500/15 text-foreground disabled:opacity-100 animate-mc-wrong";
    }
    return "opacity-45 disabled:opacity-45";
  };

  return (
    <div key={card.id} className="w-full max-w-3xl mx-auto space-y-5 animate-card-enter">
      <Card className="gradient-card shadow-card p-5 sm:p-8">
        <div className="text-center mb-6 space-y-3">
          <Badge variant="secondary" className="font-mono text-xs">
            Multiple Choice
          </Badge>
          <h3 className="text-lg sm:text-2xl font-semibold leading-snug overflow-wrap-anywhere">
            {card.question}
          </h3>
        </div>

        <div className="space-y-2.5">
          {options.map((option, index) => {
            const isCorrectOpt = showResult && index === correctIndex;
            const isWrongSelected = showResult && index === selectedIndex && index !== correctIndex;
            const showRipple = ripple?.index === index;

            return (
              <Button
                key={`${card.id}-${index}`}
                type="button"
                variant="outline"
                className={`group relative overflow-hidden w-full h-auto min-h-[3.25rem] text-left justify-start p-3.5 sm:p-4 text-sm sm:text-base rounded-xl transition-[transform,background-color,border-color,box-shadow,opacity] duration-150 ${getOptionClass(index)}`}
                onClick={(e) => handleOptionClick(index, e)}
                disabled={showResult}
              >
                {showRipple && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute w-48 h-48 rounded-full animate-mc-ripple ${
                      index === correctIndex ? "bg-emerald-500/35" : "bg-rose-500/35"
                    }`}
                    style={{ left: `${ripple.xPct}%`, top: `${ripple.yPct}%` }}
                  />
                )}
                <span className="relative z-10 flex items-start gap-3 w-full">
                  <span className="flex-shrink-0 w-7 h-7 rounded-lg gradient-primary flex items-center justify-center text-primary-foreground text-xs font-mono font-semibold mt-0.5 transition-transform duration-150 group-hover:scale-105">
                    {index + 1}
                  </span>
                  <span className="flex-1 text-left leading-relaxed whitespace-normal overflow-wrap-anywhere">
                    {option}
                  </span>
                  {isCorrectOpt && (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 flex-shrink-0 mt-0.5 animate-icon-pop" />
                  )}
                  {isWrongSelected && (
                    <XCircle className="h-5 w-5 text-rose-500 flex-shrink-0 mt-0.5 animate-icon-pop" />
                  )}
                </span>
              </Button>
            );
          })}
        </div>

        {showResult && card.explanation && (
          <div className="mt-5 p-4 rounded-xl bg-muted/60 border border-border flex items-start gap-3 text-sm animate-enter-up">
            <Lightbulb className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            <p className="text-muted-foreground leading-relaxed">{card.explanation}</p>
          </div>
        )}
      </Card>

      {showResult && !hasAnswered && (
        <div className="flex justify-center animate-enter-up" data-mc-next-cta>
          <Button
            type="button"
            onClick={handleNext}
            variant="gradient"
            size="lg"
            className="w-full sm:w-auto min-w-[220px] rounded-xl active:scale-[0.98]"
            disabled={hasAnswered || isProcessing}
          >
            <span className="mr-2">{isLastCard ? "Finish Session" : "Next Question"}</span>
            <ArrowRight className="h-4 w-4" />
            <kbd className="hidden sm:inline ml-2 text-[10px] font-mono opacity-80">[Enter]</kbd>
          </Button>
        </div>
      )}
    </div>
  );
};
