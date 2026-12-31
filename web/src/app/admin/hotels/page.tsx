import { HotelsClient } from "./hotels-client";

export const instant = false;

/*
  The title, the count beside it and the "Add hotel" button sit in one header
  row in the design, and the count only exists once the hotels have loaded, so
  the header is rendered by the client part rather than here.
*/
export default function HotelsPage() {
  return <HotelsClient />;
}
