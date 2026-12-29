import { createStore } from "../../lib/store";
import type { MixerAsk } from "./mixerLayout";

/**
 * The Volume per app shortcut asks for the mixer (shell.rs `notch://mixer`): NowPlayingView takes the request when it sees it and
 * puts it back to null. A request, not a count: the shortcut also opens the notch, so it is made BEFORE the view is there,
 * and a count read at mount looks unchanged (the mixer then needed a second press).
 * Apart from Mixer.tsx, so the notch can ask at its start without loading the mixer's own code.
 */
export const mixerRequest = createStore<MixerAsk | null>(null);
export const requestMixer = (ask: MixerAsk) => mixerRequest.set(ask);
export const dropMixerRequest = () => mixerRequest.set(null);
