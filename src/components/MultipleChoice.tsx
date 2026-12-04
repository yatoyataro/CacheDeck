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
}

export const MultipleChoice = ({
  card,
  onAnswer,
  isProcessing = false,
}: MultipleChoiceProps) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [hasAnswered, setHasAnswered] = useState(false);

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
  }, [card.id]);

  const handleOptionClick = useCallback(
    (index: number) => {
      if (showResult || hasAnswered) return;
      setSelectedIndex(index);
      setShowResult(true);
    },
    [showResult, hasAnswered]
  );

  const handleNext = useCallback(() => {
    if (hasAnswered || isProcessing || selectedIndex === null) return;
    setHasAnswered(true);
    onAnswer(selectedIndex === correctIndex, selectedIndex);
  }, [hasAnswered, isProcessing, selectedIndex, correctIndex, onAnswer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (!showResult) {
        const num = Number(e.key);
        if (num >= 1 && num <= options.length) {
          e.preventDefault();
          handleOptionClick(num - 1);
        }
      } else if (e.key === "Enter" && !hasAnswered && !isProcessing) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showResult, options.length, hasAnswered, isProcessing, handleOptionClick, handleNext]);

  const getOptionClass = (index: number) => {
    if (!showResult) return "hover:border-primary/50 hover:bg-primary/5";
    if (index === correctIndex) return "border-emerald-500 bg-emerald-500/10 text-foreground";
    if (index === selectedIndex && index !== correctIndex) return "border-rose-500 bg-rose-500/10 text-foreground";
    return "opacity-50";
  };

  return (
    <div className="w-full max-w-3xl mx-auto space-y-5">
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
          {options.map((option, index) => (
            <Button
              key={`${card.id}-${index}`}
              type="button"
              variant="outline"
              className={`w-full h-auto min-h-[3.25rem] text-left justify-start p-3.5 sm:p-4 text-sm sm:text-base rounded-xl transition-smooth ${getOptionClass(index)}`}
              onClick={() => handleOptionClick(index)}
              disabled={showResult}
            >
              <span className="flex items-start gap-3 w-full">
                <span className="flex-shrink-0 w-7 h-7 rounded-lg gradient-primary flex items-center justify-center text-white text-xs font-mono font-semibold mt-0.5">
                  {index + 1}
                </span>
                <span className="flex-1 text-left leading-relaxed whitespace-normal overflow-wrap-anywhere">
                  {option}
                </span>
                {showResult && index === correctIndex && (
                  <CheckCircle2 className="h-5 w-5 text-emerald-500 flex-shrink-0 mt-0.5" />
                )}
                {showResult && index === selectedIndex && index !== correctIndex && (
                  <XCircle className="h-5 w-5 text-rose-500 flex-shrink-0 mt-0.5" />
                )}
              </span>
            </Button>
          ))}
        </div>

        {showResult && card.explanation && (
          <div className="mt-5 p-4 rounded-xl bg-muted/60 border border-border flex items-start gap-3 text-sm">
            <Lightbulb className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            <p className="text-muted-foreground leading-relaxed">{card.explanation}</p>
          </div>
        )}
      </Card>

      {showResult && !hasAnswered && (
        <div className="flex justify-center">
          <Button
            type="button"
            onClick={handleNext}
            variant="gradient"
            size="lg"
            className="w-full sm:w-auto min-w-[220px] rounded-xl"
            disabled={hasAnswered || isProcessing}
          >
            <span className="mr-2">Next Question</span>
            <ArrowRight className="h-4 w-4" />
            <kbd className="hidden sm:inline ml-2 text-[10px] font-mono opacity-80">[Enter]</kbd>
          </Button>
        </div>
      )}
    </div>
  );
};
