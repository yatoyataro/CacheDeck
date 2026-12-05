/**
 * DeckStatsCard Component
 * Displays deck-specific statistics during study
 */

import { useQuery } from "@tanstack/react-query";
import { getDeckStats } from "@/services/statsService";
import { queryKeys } from "@/lib/queryCache";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Target,
  TrendingUp,
  Flag,
  BookOpen,
  BarChart3,
  Clock,
} from "lucide-react";

interface DeckStatsCardProps {
  deckId: string;
  compact?: boolean;
  onStartStudying?: () => void;
  canStudy?: boolean;
}

export function DeckStatsCard({ deckId, compact = false, onStartStudying, canStudy = true }: DeckStatsCardProps) {
  const { data: stats, isLoading, error } = useQuery({
    queryKey: queryKeys.deckStats(deckId),
    queryFn: () => getDeckStats(deckId),
    enabled: Boolean(deckId),
  });

  if (isLoading) {
    return (
      <Card className="gradient-card shadow-card">
        <CardHeader>
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-4 w-28" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-3 w-full rounded-full" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive">
        <CardHeader>
          <CardTitle className="text-destructive text-sm">Error Loading Stats</CardTitle>
          <CardDescription className="text-xs">
            {error instanceof Error ? error.message : "Failed to load deck statistics"}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!stats) return null;

  const { deck, statistics } = stats;

  if (compact) {
    return (
      <Card className="gradient-card shadow-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <BarChart3 className="h-5 w-5" />
            {deck.name}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Progress</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {statistics.completion_percentage.toFixed(0)}%
              </span>
            </div>
            <Progress value={statistics.completion_percentage} />
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-xs text-muted-foreground">Studied</p>
              <p className="text-lg font-bold tabular-nums">{statistics.cards_studied}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Accuracy</p>
              <p className="text-lg font-bold tabular-nums">{statistics.accuracy_percentage.toFixed(0)}%</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Flagged</p>
              <p className="text-lg font-bold text-yellow-600 tabular-nums">{statistics.flagged_count}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="gradient-card shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            {deck.name}
          </CardTitle>
          <CardDescription>{deck.card_count} total cards</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium flex items-center gap-2">
                  <Target className="h-4 w-4" />
                  Completion
                </span>
                <span className="text-sm font-medium tabular-nums">
                  {statistics.completion_percentage.toFixed(1)}%
                </span>
              </div>
              <Progress value={statistics.completion_percentage} className="h-3" />
              <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                {statistics.cards_studied} of {statistics.total_cards} cards studied
              </p>
            </div>

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="grid grid-cols-2 gap-4 flex-1">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-primary/10">
                    <TrendingUp className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold tabular-nums">
                      {statistics.accuracy_percentage.toFixed(1)}%
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {statistics.total_correct}/{statistics.total_attempts} correct
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-yellow-500/10">
                    <Flag className="h-4 w-4 text-yellow-600" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold tabular-nums">{statistics.flagged_count}</p>
                    <p className="text-xs text-muted-foreground">Cards flagged</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-blue-500/10">
                    <Clock className="h-4 w-4 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold tabular-nums">{statistics.session_count}</p>
                    <p className="text-xs text-muted-foreground">Study sessions</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-green-500/10">
                    <BarChart3 className="h-4 w-4 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">
                      {statistics.last_studied_at
                        ? new Date(statistics.last_studied_at).toLocaleDateString()
                        : "Not studied"}
                    </p>
                    <p className="text-xs text-muted-foreground">Last studied</p>
                  </div>
                </div>
              </div>

              {onStartStudying && (
                <Button
                  onClick={onStartStudying}
                  variant="gradient"
                  size="lg"
                  disabled={!canStudy}
                  className="w-full md:w-auto rounded-xl font-semibold shrink-0"
                >
                  Start Studying
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {stats.flagged_cards.length > 0 && (
        <Card className="gradient-card shadow-card">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Flag className="h-5 w-5 text-yellow-600" />
              Flagged Cards ({stats.flagged_cards.length})
            </CardTitle>
            <CardDescription>Cards that need extra attention</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {stats.flagged_cards.map((card) => (
                <div
                  key={card.card_id}
                  className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{card.question}</p>
                    <p className="text-xs text-muted-foreground">
                      Last reviewed:{" "}
                      {card.last_reviewed
                        ? new Date(card.last_reviewed).toLocaleDateString()
                        : "Never"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 ml-2">
                    <Badge variant={card.accuracy < 50 ? "destructive" : "secondary"}>
                      {card.accuracy.toFixed(0)}%
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {card.attempts} attempts
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {stats.recent_sessions.length > 0 && (
        <Card className="gradient-card shadow-card">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Clock className="h-5 w-5" />
              Recent Sessions
            </CardTitle>
            <CardDescription>Latest study sessions for this deck</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.recent_sessions.slice(0, 5).map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">
                        {session.mode}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {new Date(session.started_at).toLocaleDateString()} at{" "}
                        {new Date(session.started_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>
                  <div className="text-right ml-2 tabular-nums">
                    <p className="text-sm font-medium">
                      {session.cards_correct}/{session.cards_studied}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {session.accuracy.toFixed(0)}% • {session.duration_minutes}min
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
