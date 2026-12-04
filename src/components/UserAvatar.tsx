import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { User, LogOut, ChevronDown, BookOpen } from "lucide-react";
import { authService } from "@/services/authService";
import { getProfile } from "@/services/profileService";
import { useToast } from "@/hooks/use-toast";

export const UserAvatar = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!user) return;
      try {
        const profile = await getProfile();
        if (!cancelled) {
          setDisplayName(profile.display_name || user.name || null);
          setAvatarUrl(profile.avatar_url || user.image || null);
          setImageError(false);
        }
      } catch {
        if (!cancelled) {
          setDisplayName(user.name || null);
          setAvatarUrl(user.image || null);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setIsOpen(false);
    const { error } = await authService.signOut();
    if (error) {
      toast({
        title: "Sign out failed",
        description: error.message,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Signed out",
        description: "You have been signed out cleanly.",
      });
      navigate("/");
    }
  };

  if (!user) return null;

  const label = displayName || user.email?.split("@")[0] || "Learner";
  const initial = label.charAt(0).toUpperCase();

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-muted/70 transition-smooth focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {avatarUrl && !imageError ? (
          <img
            src={avatarUrl}
            alt={label}
            className="w-8 h-8 rounded-lg object-cover border border-border"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center text-white font-semibold text-sm shadow-sm">
            {initial}
          </div>
        )}
        <span className="hidden sm:inline text-sm font-medium max-w-[110px] truncate">{label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-60 bg-popover border border-border rounded-xl shadow-lg z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-border bg-muted/40">
            <p className="text-sm font-semibold truncate">{label}</p>
            <p className="text-xs text-muted-foreground truncate">{user.email}</p>
          </div>

          <div className="p-1.5 space-y-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                navigate("/decks");
              }}
              className="w-full px-3 py-2 text-sm text-left rounded-lg hover:bg-muted transition-colors flex items-center gap-2.5"
            >
              <BookOpen className="h-4 w-4 text-muted-foreground" />
              <span>My Decks</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                navigate("/profile");
              }}
              className="w-full px-3 py-2 text-sm text-left rounded-lg hover:bg-muted transition-colors flex items-center gap-2.5"
            >
              <User className="h-4 w-4 text-muted-foreground" />
              <span>Profile & Preferences</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={handleLogout}
              className="w-full px-3 py-2 text-sm text-left rounded-lg hover:bg-destructive/10 transition-colors flex items-center gap-2.5 text-destructive"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
