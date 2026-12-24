import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { getPadelDay } from "@/lib/padel";
import PadelDayEditor from "./PadelDayEditor";

export const dynamic = "force-dynamic";

export default async function PadelDayPage({ params }: { params: Promise<{ date: string }> }) {
  if (!(await requireAuth())) redirect("/login");
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  return <PadelDayEditor key={date} initial={await getPadelDay(date)} />;
}
