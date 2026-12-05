import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Moon, Sun, Plus, BookOpen, LayoutDashboard } from "lucide-react";
import { Lightning } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { AuthDialog } from "@/components/AuthDialog";
import { COOKIE_CONSENT_STORAGE_KEY } from "@/components/CookieConsent";
import { UserAvatar } from "@/components/UserAvatar";

export const Header = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isDark, setIsDark] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const { isAuthenticated, loading } = useAuth();

  useEffect(() => {
    const stored = localStorage.getItem("darkMode");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const enabled = stored !== null ? stored === "true" : prefersDark;
    setIsDark(enabled);
    document.documentElement.classList.toggle("dark", enabled);
  }, []);

  const toggleDarkMode = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      const consentRaw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
      const allowed = !consentRaw || Boolean(JSON.parse(consentRaw)?.preferences);
      if (allowed) {
        localStorage.setItem("darkMode", String(next));
      }
    } catch {
      // Ignore storage errors
    }
  };

  const navItems = [
    { label: "Dashboard", path: "/", icon: LayoutDashboard },
    { label: "Decks", path: "/decks", icon: BookOpen },
    { label: "Create", path: "/upload", icon: Plus },
  ];

  return (
    <header className="border-b border-border/80 bg-background/80 backdrop-blur-md sticky top-0 z-40">
      <div className="container mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <button
          type="button"
          onClick={() => navigate("/")}
          className="flex items-center gap-2.5 group focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg pr-2"
        >
          <div className="w-9 h-9 rounded-xl gradient-primary flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
            <Lightning weight="duotone" className="w-5 h-5 text-primary-foreground" />
          </div>
          <div className="text-left">
            <span className="font-display font-bold text-lg tracking-tight block leading-none">
              <span className="text-primary">Cache</span>Deck
            </span>
            <span className="text-[10px] font-mono text-muted-foreground tracking-wider uppercase hidden sm:block">
              Smart Study Studio
            </span>
          </div>
        </button>

        {/* Desktop Nav */}
        {isAuthenticated && (
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border/60">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-smooth ${
                    active
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleDarkMode}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="rounded-xl"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </Button>

          {isAuthenticated ? (
            <UserAvatar />
          ) : (
            <Button
              variant="gradient"
              size="sm"
              onClick={() => setAuthDialogOpen(true)}
              disabled={loading}
              className="rounded-xl font-semibold px-4"
            >
              Sign In
            </Button>
          )}
        </div>
      </div>

      <AuthDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} />
    </header>
  );
};
