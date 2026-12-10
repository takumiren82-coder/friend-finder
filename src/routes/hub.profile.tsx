import { createFileRoute } from "@tanstack/react-router";
import { BottomNav } from "@/components/BottomNav";
import { ProfileView } from "@/components/ProfileView";
import { getMyName } from "@/lib/identity";
import { myProfile } from "@/lib/social";

export const Route = createFileRoute("/hub/profile")({
  component: MyProfilePage,
});

function MyProfilePage() {
  const profile = myProfile(getMyName());
  return (
    <>
      <ProfileView profile={profile} isMine />
      <BottomNav active="profile" />
    </>
  );
}
