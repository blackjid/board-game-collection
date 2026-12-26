const day = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});

/** A play's date, rendered on the server: see the time zone rule in lib/stats.ts */
export const formatDay = (date: Date) => day.format(date);
