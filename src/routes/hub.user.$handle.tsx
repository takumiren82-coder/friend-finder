import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BottomNav } from "@/components/BottomNav";
import { ProfileView } from "@/components/ProfileView";
import { getMyName } from "@/lib/identity";
import { myProfile, profileByHandle } from "@/lib/social";

export const Route = createFileRoute("/hub/user/$handle")({
  component: UserProfilePage,
});

function UserProfilePage() {
  const { handle } = Route.useParams();
  const navigate = useNavigate();
  const mine = myProfile(getMyName());
  const profile = profileByHandle(handle, mine);

  if (!profile) {
    return (
      <div className="hub-screen-bg flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="font-heading text-lg font-semibold">Profile not found</p>
        <p className="text-sm text-muted-foreground">@{handle} doesn't exist (yet).</p>
        <button
          type="button"
          onClick={() => navigate({ to: "/hub/feed" })}
          className="gold-btn press mt-2 rounded-full px-6 py-2.5 text-sm"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const isMine = profile.handle === mine.handle;
  return (
    <>
      <ProfileView profile={profile} isMine={isMine} showBack={!isMine} />
      <BottomNav active="profile" />
    </>
  );
}
