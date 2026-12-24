import { notFound, redirect } from "next/navigation";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { sessionOptions, SessionData } from "@/lib/session";
import { getWorkoutDetail } from "@/lib/workouts";
import WorkoutEditor from "./WorkoutEditor";

export const dynamic = "force-dynamic";

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.isLoggedIn) redirect("/login");

  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const detail = await getWorkoutDetail(id);
  if (!detail) notFound();

  return <WorkoutEditor initial={detail} />;
}
