/**
 * UserStatsOverview Component
 * Displays comprehensive user statistics on the Dashboard
 */

import { useQuery } from "@tanstack/react-query";
import { getUserStats, type UserStatistics } from "@/services/statsService";
import { useAuth } from "@/hooks/useAuth";
import { useAnimatedNumber } from "@/hooks/useAnimatedNumber";
import { queryKeys, readSessionCache, writeSessionCache } from "@/lib/queryCache";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { UserStatsSkeleton } from "@/components/ui/skeleton";
import {
  BookOpen,
  Target,
  TrendingUp,
  Clock,
  Flame,
  Flag,
  Calendar,
  BarChart,
} from "lucide-react";

export function UserStatsOverview() {
  const { user } = useAuth();
  const cacheKey = `user_stats:${user?.id || "anon"}`;

  const { data: stats, isLoading, error } = useQuery<UserStatistics>({
    queryKey: queryKeys.userStats(user?.id),
    queryFn: async () => {
      const fresh = await getUserStats();
      writeSessionCache(cacheKey, fresh);
      return fresh;
    },
    enabled: Boolean(user?.id),
    initialData: () => readSessionCache<UserStatistics>(cacheKey),
  });

  const overview = stats?.overview;
  const performance = stats?.performance;

  const animDecks = useAnimatedNumber(overview?.total_decks ?? 0);
  const animProgress = useAnimatedNumber(overview?.study_progress_percentage ?? 0);
  const animAccuracy = useAnimatedNumber(performance?.overall_accuracy ?? 0);
  const animStreak = useAnimatedNumber(performance?.best_streak ?? 0);
  const animHours = useAnimatedNumber(overview?.total_study_hours ?? 0);
  const animFlagged = useAnimatedNumber(overview?.flagged_cards ?? 0);
  const animDays = useAnimatedNumber(overview?.days_active_last_30 ?? 0);

  if (isLoading && !stats) {
    return <UserStatsSkeleton />;
  }

  if (error && !stats) {
    return (
      <Card className="border-destructive">
        <CardHeader>
          <CardTitle className="text-destructive text-sm sm:text-base">Error Loading Statistics</CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            {error instanceof Error ? error.message : "Failed to load statistics"}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!stats || !overview || !performance) return null;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Main Stats Grid */}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="gradient-card shadow-card hover:-translate-y-0.5 hover:shadow-card-hover transition-[transform,box-shadow] duration-200 animate-enter-up">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Total Decks</CardTitle>
            <BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold tabular-nums">{animDecks}</div>
            <p className="text-[10px] sm:text-xs text-muted-foreground tabular-nums">
              {overview.total_cards} total cards
            </p>
          </CardContent>
        </Card>

        <Card
          className="gradient-card shadow-card hover:-translate-y-0.5 hover:shadow-card-hover transition-[transform,box-shadow] duration-200 animate-enter-up"
          style={{ animationDelay: "50ms" }}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Study Progress</CardTitle>
            <Target className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold tabular-nums">
              {animProgress.toFixed(1)}%
            </div>
            <Progress value={overview.study_progress_percentage} className="mt-2" />
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-2 tabular-nums">
              {overview.cards_studied} of {overview.total_cards} cards studied
            </p>
          </CardContent>
        </Card>

        <Card
          className="gradient-card shadow-card hover:-translate-y-0.5 hover:shadow-card-hover transition-[transform,box-shadow] duration-200 animate-enter-up"
          style={{ animationDelay: "100ms" }}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Overall Accuracy</CardTitle>
            <TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold tabular-nums">
              {animAccuracy.toFixed(1)}%
            </div>
            <Progress value={performance.overall_accuracy} className="mt-2" />
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-2 tabular-nums">
              {performance.total_correct} of {performance.total_attempts} correct
            </p>
          </CardContent>
        </Card>

        <Card
          className="gradient-card shadow-card hover:-translate-y-0.5 hover:shadow-card-hover transition-[transform,box-shadow] duration-200 animate-enter-up"
          style={{ animationDelay: "150ms" }}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Best Streak</CardTitle>
            <Flame className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold tabular-nums">{animStreak}</div>
            <p className="text-[10px] sm:text-xs text-muted-foreground tabular-nums">
              Avg streak: {performance.average_current_streak.toFixed(1)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Secondary Stats */}
      <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
        <Card className="gradient-card shadow-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Study Time</CardTitle>
            <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold tabular-nums">
              {animHours.toFixed(1)}h
            </div>
            <p className="text-[10px] sm:text-xs text-muted-foreground tabular-nums">
              {overview.total_sessions} sessions
            </p>
          </CardContent>
        </Card>

        <Card className="gradient-card shadow-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Flagged Cards</CardTitle>
            <Flag className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-yellow-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold tabular-nums">{animFlagged}</div>
            <p className="text-[10px] sm:text-xs text-muted-foreground">
              Cards needing review
            </p>
          </CardContent>
        </Card>

        <Card className="gradient-card shadow-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Active Days</CardTitle>
            <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold tabular-nums">{animDays}</div>
            <p className="text-[10px] sm:text-xs text-muted-foreground">
              Last 30 days
            </p>
          </CardContent>
        </Card>

        <Card className="gradient-card shadow-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">Last Activity</CardTitle>
            <BarChart className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xs sm:text-sm font-medium">
              {overview.last_activity
                ? new Date(overview.last_activity).toLocaleDateString()
                : "No activity yet"}
            </div>
            <p className="text-[10px] sm:text-xs text-muted-foreground">
              {overview.last_activity
                ? new Date(overview.last_activity).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Start studying!"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Flagged Cards & Recent Sessions */}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 lg:grid-cols-2">
        {stats.flagged_cards.length > 0 && (
          <Card className="gradient-card shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Flag className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-500" />
                Flagged Cards ({stats.flagged_cards.length})
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">Cards that need extra attention</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {stats.flagged_cards.slice(0, 10).map((card) => (
                  <div
                    key={card.card_id}
                    className="flex items-center justify-between p-2 sm:p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex-1 min-w-0 pr-2">
                      <p className="text-xs sm:text-sm font-medium truncate">{card.question}</p>
                      <p className="text-[10px] sm:text-xs text-muted-foreground truncate">{card.deck_name}</p>
                    </div>
                    <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
                      <Badge variant={card.accuracy < 50 ? "destructive" : "secondary"} className="text-[10px] sm:text-xs px-1.5 sm:px-2">
                        {card.accuracy.toFixed(0)}%
                      </Badge>
                      <span className="text-[10px] sm:text-xs text-muted-foreground whitespace-nowrap hidden xs:inline tabular-nums">
                        {card.attempts} tries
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
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Clock className="h-4 w-4 sm:h-5 sm:w-5" />
                Recent Sessions
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">Your latest study sessions</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {stats.recent_sessions.slice(0, 5).map((session) => (
                  <div
                    key={session.session_id}
                    className="flex items-center justify-between p-2 sm:p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex-1 min-w-0 pr-2">
                      <p className="text-xs sm:text-sm font-medium truncate">{session.deck_name}</p>
                      <div className="flex items-center gap-1 sm:gap-2 mt-1 flex-wrap">
                        <Badge variant="outline" className="text-[10px] sm:text-xs">
                          {session.mode}
                        </Badge>
                        <span className="text-[10px] sm:text-xs text-muted-foreground">
                          {new Date(session.started_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0 tabular-nums">
                      <p className="text-xs sm:text-sm font-medium">
                        {session.cards_correct}/{session.cards_studied}
                      </p>
                      <p className="text-[10px] sm:text-xs text-muted-foreground whitespace-nowrap">
                        {session.accuracy.toFixed(0)}% • {session.duration_minutes}m
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
