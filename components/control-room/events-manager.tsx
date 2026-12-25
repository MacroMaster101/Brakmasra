"use client";

import { Info } from "lucide-react";
import { setActiveEventAction } from "@/app/admin/event-actions";
import { SectionGate, SectionPanel, StatusPill } from "@/components/control-room/shared";
import { useCrForm } from "@/components/control-room/store-shared";
import { useLanguage } from "@/components/language-provider";
import { localizeServerMessage } from "@/lib/i18n";
import type { SectionData } from "@/lib/control-room-validation";
import type { EventSetting } from "@/lib/site-event-state";
import { SITE_EVENTS } from "@/lib/site-events";

function EventCard({ event, active, revision }: { event: (typeof SITE_EVENTS)[number]; active: boolean; revision: string }) {
  const { t, lang } = useLanguage();
  const { state, pending, onSubmit } = useCrForm(setActiveEventAction);
  return (
    <li className="cr-event-card">
      <div>
        <h3>{t[event.labelKey]}</h3>
        <p>{t[event.descriptionKey]}</p>
        {state.status === "error" && <p className="cr-event-error" role="alert">{localizeServerMessage(state.message, lang)}</p>}
      </div>
      <form onSubmit={onSubmit}>
        <input type="hidden" name="event" value={active ? "" : event.id} />
        <input type="hidden" name="revision" value={revision} />
        <StatusPill tone={active ? "on" : "off"}>{active ? t.crOn : t.crOff}</StatusPill>
        <button className="cr-event-switch" type="submit" role="switch" aria-checked={active} aria-label={t[event.labelKey]} disabled={pending}><span aria-hidden="true" /></button>
      </form>
    </li>
  );
}

export function EventsManager({ setting }: { setting: SectionData<EventSetting> }) {
  const { t } = useLanguage();
  return (
    <>
      <SectionPanel page id="cr-events-title" title="crTabEvents" desc="crEventsDesc">
        <SectionGate data={setting}>
          {({ active, revision }) => (
            <>
            <ul className="cr-event-list">
              {SITE_EVENTS.map((event) => <EventCard key={event.id} event={event} active={active === event.id} revision={revision} />)}
            </ul>
            <p className="cr-note"><Info aria-hidden="true" /><span>{t.crEventsDarkNote}</span></p>
            </>
          )}
        </SectionGate>
      </SectionPanel>
    </>
  );
}
