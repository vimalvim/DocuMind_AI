import type { Metadata } from "next";
import ProfileCard from "@/components/ProfileCard";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-serif text-4xl">Profile</h1>
      <ProfileCard />
    </div>
  );
}
