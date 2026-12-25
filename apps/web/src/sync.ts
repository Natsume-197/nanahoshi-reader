import { deviceSync } from "@nanahoshi/reader/modules/sync/device";
import { place } from "./place";

/** Goes on with what was left half done as soon as the web is opened. */
export const sync = deviceSync({ place });
