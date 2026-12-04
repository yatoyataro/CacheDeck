import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNavigation } from "@/components/mobile/BottomNavigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { authService } from "@/services/authService";
import { deleteAccount, getProfile, updateProfile } from "@/services/profileService";
import { ArrowLeft, Loader2, LogOut, Mail, Save, Trash2, User } from "lucide-react";

const UserProfile = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      navigate("/");
      return;
    }
    loadProfile();
  }, [isAuthenticated, authLoading]);

  const loadProfile = async () => {
    try {
      setLoading(true);
      const profile = await getProfile();
      setDisplayName(profile.display_name || "");
      setAvatarUrl(profile.avatar_url || "");
    } catch (err) {
      toast({
        title: "Could not load profile",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await updateProfile({
        display_name: displayName.trim() || null,
        avatar_url: avatarUrl.trim() || null,
      });
      toast({
        title: "Profile saved",
        description: "Your profile has been updated.",
      });
    } catch (err) {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "Could not save profile.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmation !== "CONFIRM") return;
    try {
      setDeleting(true);
      await deleteAccount();
      await authService.signOut();
      toast({
        title: "Account data deleted",
        description: "All decks, cards, stats, and uploaded files have been removed.",
      });
      navigate("/");
    } catch (err) {
      toast({
        title: "Deletion failed",
        description: err instanceof Error ? err.message : "Could not delete account.",
        variant: "destructive",
      });
      setDeleting(false);
    }
  };

  const handleLogout = async () => {
    await authService.signOut();
    toast({ title: "Signed out" });
    navigate("/");
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-6 md:py-8 flex-1 max-w-2xl space-y-6">
        <Button variant="ghost" onClick={() => navigate("/")} className="-ml-2">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        {loading ? (
          <Card className="p-12 flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </Card>
        ) : (
          <>
            <Card className="p-6 gradient-card shadow-card space-y-5">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl gradient-primary flex items-center justify-center text-white text-xl font-bold">
                  {(displayName || user?.email || "L").charAt(0).toUpperCase()}
                </div>
                <div>
                  <h1 className="text-xl font-bold">{displayName || user?.name || "Learner"}</h1>
                  <p className="text-sm text-muted-foreground flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    {user?.email}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSave} className="space-y-4 pt-2 border-t border-border">
                <div className="space-y-2">
                  <Label htmlFor="profile-name" className="flex items-center gap-1.5">
                    <User className="w-4 h-4" /> Display Name
                  </Label>
                  <Input
                    id="profile-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Shown on shared decks"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="profile-avatar">Avatar URL (Optional)</Label>
                  <Input
                    id="profile-avatar"
                    type="url"
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="https://example.com/avatar.png"
                  />
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <Button type="submit" variant="gradient" disabled={saving} className="rounded-xl">
                    {saving ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</>
                    ) : (
                      <><Save className="w-4 h-4 mr-2" /> Save Profile</>
                    )}
                  </Button>
                  <Button type="button" variant="outline" onClick={handleLogout} className="rounded-xl">
                    <LogOut className="w-4 h-4 mr-2" /> Sign Out
                  </Button>
                </div>
              </form>
            </Card>

            <Card className="p-6 border-destructive/30 bg-destructive/5 space-y-4">
              <div className="flex items-center gap-2 text-destructive">
                <Trash2 className="w-5 h-5" />
                <h2 className="text-lg font-bold">Danger Zone</h2>
              </div>
              <p className="text-sm text-muted-foreground">
                Permanently delete your decks, cards, study history, share links, and uploaded documents from LarahCacheDeck.
              </p>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" className="rounded-xl">
                    Delete My Data
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete all your account data?</AlertDialogTitle>
                    <AlertDialogDescription className="space-y-3">
                      <p>This action cannot be undone. Type <strong>CONFIRM</strong> below to proceed.</p>
                      <Input
                        value={deleteConfirmation}
                        onChange={(e) => setDeleteConfirmation(e.target.value)}
                        placeholder="Type CONFIRM"
                      />
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel onClick={() => setDeleteConfirmation("")}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      disabled={deleteConfirmation !== "CONFIRM" || deleting}
                      onClick={handleDeleteAccount}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      {deleting ? "Deleting..." : "Confirm Delete"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </Card>
          </>
        )}
      </main>

      <Footer />
      <BottomNavigation />
    </div>
  );
};

export default UserProfile;
