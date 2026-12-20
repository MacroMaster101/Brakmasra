import { loadSection, noIndex, requireControlRoom } from "@/app/admin/access";
import { EventsManager } from "@/components/control-room/events-manager";
import { getEventSetting } from "@/lib/site-event-state";
export const metadata = { title: "Events", robots: noIndex };
export default async function EventsPage() {
  await requireControlRoom("manage_content", "/admin/events");
  return <EventsManager setting={await loadSection(getEventSetting)} />;
}
