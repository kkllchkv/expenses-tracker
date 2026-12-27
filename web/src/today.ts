import { dayOf } from "../../core/src/index.ts";

// The day in Ho Chi Minh City by the browser clock.
export const today = () => dayOf(Date.now() / 1000);
