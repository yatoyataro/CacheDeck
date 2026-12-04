import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Cookie, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const STORAGE_KEY = "lcd_cookie_consent_v1";
const OPEN_EVENT = "larahcachedeck:open-cookie-settings";

interface ConsentState {
  essential: true;
  preferences: boolean;
  savedAt: string;
}

export function openCookieSettings() {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT));
}

export const CookieConsent = () => {
  const [showBanner, setShowBanner] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const [preferencesAllowed, setPreferencesAllowed] = useState(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        setShowBanner(true);
      } else {
        const parsed = JSON.parse(raw) as ConsentState;
        setPreferencesAllowed(Boolean(parsed.preferences));
      }
    } catch {
      setShowBanner(true);
    }

    const handleOpen = () => setShowDialog(true);
    window.addEventListener(OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_EVENT, handleOpen);
  }, []);

  const saveConsent = (preferences: boolean) => {
    const state: ConsentState = {
      essential: true,
      preferences,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (!preferences) {
      localStorage.removeItem("darkMode");
    }
    setPreferencesAllowed(preferences);
    setShowBanner(false);
    setShowDialog(false);
  };

  return (
    <>
      {showBanner && (
        <aside
          role="region"
          aria-label="Cookie consent"
          className="fixed bottom-16 md:bottom-4 left-4 right-4 md:left-auto md:right-6 md:max-w-md z-50 bg-card border border-border rounded-2xl shadow-xl p-4 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center flex-shrink-0">
              <Cookie className="w-5 h-5" />
            </div>
            <div className="flex-1 space-y-2">
              <p className="text-sm font-semibold">Cookies &amp; Privacy</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                LarahCacheDeck uses essential session cookies for Neon Auth and optional local storage for your dark-mode preference. No third-party ad trackers.{" "}
                <Link to="/cookies" className="text-primary underline">
                  Learn more
                </Link>
                .
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  size="sm"
                  variant="gradient"
                  onClick={() => saveConsent(true)}
                  className="text-xs"
                >
                  Accept All
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => saveConsent(false)}
                  className="text-xs"
                >
                  Essential Only
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowDialog(true)}
                  className="text-xs"
                >
                  Customize
                </Button>
              </div>
            </div>
          </div>
        </aside>
      )}

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              Cookie &amp; Storage Preferences
            </DialogTitle>
            <DialogDescription>
              Manage how LarahCacheDeck stores data in your browser.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between gap-4 p-3 rounded-xl bg-muted/50 border border-border">
              <div>
                <Label className="text-sm font-medium">Essential Auth &amp; Security</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Required for Neon Auth sign-in sessions and CSRF protection.
                </p>
              </div>
              <Switch checked disabled aria-label="Essential cookies always active" />
            </div>

            <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-border">
              <div>
                <Label htmlFor="pref-cookies" className="text-sm font-medium">
                  UI Preferences
                </Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Remembers your light/dark theme and study mode defaults.
                </p>
              </div>
              <Switch
                id="pref-cookies"
                checked={preferencesAllowed}
                onCheckedChange={setPreferencesAllowed}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => saveConsent(false)}>
              Essential Only
            </Button>
            <Button variant="gradient" onClick={() => saveConsent(preferencesAllowed)}>
              Save Preferences
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
