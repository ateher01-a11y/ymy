"use client";

import { useTransition } from "react";
import { setDestination } from "@/app/actions/destination";

/**
 * A city select inside another form (the catalog filters) that saves the delivery city at once, the same as
 * the header picker: every price on the site then shows delivery to that city, without pressing "Apply".
 */
export function DestinationSelect({ lang, ...props }: React.ComponentProps<"select"> & { lang: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      {...props}
      aria-busy={pending}
      onChange={(e) => {
        const fd = new FormData();
        fd.set("city", e.currentTarget.value);
        fd.set("lang", lang);
        start(() => setDestination(fd));
      }}
    />
  );
}
