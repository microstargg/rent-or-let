/**
 * Enquiry pipeline stages. Kept out of the "use client" select component so server
 * pages can use the list too (a value exported from a client file is only a
 * reference on the server, not the array).
 */
export const PIPELINE_STAGES: Array<{ value: string; label: string }> = [
  { value: "new", label: "New" },
  { value: "viewing_booked", label: "Viewing booked" },
  { value: "application", label: "Applied" },
  { value: "referencing", label: "Referencing" },
  { value: "offer", label: "Offer" },
  { value: "closed_won", label: "Let agreed" },
  { value: "closed_lost", label: "Not going ahead" },
];
