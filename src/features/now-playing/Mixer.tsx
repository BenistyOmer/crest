import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CaretDown, SpeakerHigh, SpeakerLow, SpeakerNone, SpeakerSimpleSlash } from "../../ui/iconset";
import { content, springs } from "../../design/motion";
import { holdOpen } from "../../notch/useNotchState";
import { createStore } from "../../lib/store";
import { isMac } from "../../platform/native";
import { mixer, systemControls, type AppVolume, type VolumeState } from "../../platform/services";
import { t } from "../../i18n";
import { sliderKey } from "../../ui/sliderKey";
import { sameAnswer } from "../taskbar/quickMemory";

/*
 * Volume per app (issue #4), like the Windows volume mixer:
 *                      ⏮  ⏯  ⏭                [⌄]
 *   ─────────────────────────────────────────────
 *   [●]  Spotify         ━━━━━━━━━━━━━━━━━━  72   ← playing app on top
 *   [🔊] System          ━━━━━━━━━━━━━━━━━━  42
 *   [●]  Google Chrome   ━━━━━━━━━━━━━━━━━━ 100
 * The arrow on the right of the controls opens the list.
 */

const POLL_MS = 1500;
export { MIXER_ROW, MIXER_MAX_ROWS, MIXER_CHROME, mixerPanelHeight, mixerRowsFit } from "./mixerLayout";
import { MIXER_ROW } from "./mixerLayout";

/**
 * The Volume per app shortcut asks for the mixer (shell.rs `notch://mixer`): NowPlayingView takes the request when it sees it and
 * puts it back to false. A flag, not a count: the shortcut also opens the notch, so the request is made BEFORE the view is there,
 * and a count read at mount looks unchanged (the mixer then needed a second press).
 */
export const mixerRequest = createStore(false);
export const requestMixer = () => mixerRequest.set(true);
/** Dropped unasked when the Music tool cannot take it, so it does not open the mixer on some later, unrelated open. */
export const dropMixerRequest = () => mixerRequest.set(false);

type VolumePatch = { level?: number; muted?: boolean };

/** A drag fires on every pointer move: this sends at most one call per 50 ms per key, in order, and always ends with the last value. */
function throttle(send: (key: string, patch: VolumePatch) => unknown) {
  const slots = new Map<string, { last: number; pending: VolumePatch | null; timer: number }>();
  return (key: string, patch: VolumePatch) => {
    const slot = slots.get(key) ?? { last: 0, pending: null, timer: 0 };
    slots.set(key, slot);
    slot.pending = { ...slot.pending, ...patch };
    if (slot.timer) return;
    const flush = () => {
      slot.timer = 0;
      slot.last = Date.now();
      const p = slot.pending;
      slot.pending = null;
      if (p) void send(key, p);
    };
    const wait = slot.last + 50 - Date.now();
    if (wait <= 0) flush();
    else slot.timer = window.setTimeout(flush, wait);
  };
}

const sendApp = throttle((id, patch) => mixer.set(id, patch));
/** The system volume, throttled the same way (also used by the overview's slider). */
export const sendSystemVolume = throttle((_, patch) => systemControls.setVolume(patch));

export interface MixerData {
  apps: AppVolume[];
  system: VolumeState | null;
  /** The first list is in (or the last open's): until then the list says nothing rather than that no app plays sound. */
  ready: boolean;
  /** The playing app's row, if Windows lists it. */
  source: AppVolume | null;
  setApp: (id: string, patch: { level?: number; muted?: boolean }) => void;
  setSystem: (patch: { level?: number; muted?: boolean }) => void;
  /** Pause polling while a slider is held, so it doesn't jump back. */
  hold: (on: boolean) => void;
}

// The last answers, across mounts: a list that opens again draws its rows (and the quick panel's mixer page its size) in its first frame.
let lastApps: AppVolume[] | null = null;
let lastSystem: VolumeState | null = null;

/** `polling`: refresh every few seconds (the list is open), starting from the last answers; otherwise it is read once, and again when `player` changes, for the playing app's name. Nothing on a Mac, which has no mixer. */
export function useMixer(polling: boolean, player?: string): MixerData {
  const [apps, setApps] = useState<AppVolume[]>(() => (polling && lastApps) || []);
  const [system, setSystem] = useState<VolumeState | null>(() => (polling ? lastSystem : null));
  const [ready, setReady] = useState(() => polling && lastApps !== null);
  const held = useRef(0);

  useEffect(() => {
    if (isMac) return;
    let alive = true;
    // A poll that finds nothing new renders nothing: each row would measure its layout again.
    const load = () => {
      if (held.current > 0) return;
      void mixer.list().then(
        (list) => {
          if (!alive || held.current > 0) return;
          lastApps = list;
          setApps((was) => (sameAnswer(was, list) ? was : list));
          setReady(true);
        },
        () => alive && setReady(true),
      );
      void systemControls.volume().then((v) => {
        if (!alive || held.current > 0) return;
        lastSystem = v;
        setSystem((was) => (sameAnswer(was, v) ? was : v));
      }, () => {});
    };
    load();
    const id = polling ? setInterval(load, POLL_MS) : undefined;
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [polling, player]);

  const unmute = (patch: { level?: number; muted?: boolean }) =>
    patch.level !== undefined && patch.level > 0 && patch.muted === undefined ? { ...patch, muted: false } : patch;

  return {
    apps,
    system,
    ready,
    source: apps.find((a) => a.media) ?? null,
    setApp(id, patch) {
      setApps((list) => list.map((a) => (a.id === id ? { ...a, ...unmute(patch) } : a)));
      sendApp(id, patch);
    },
    setSystem(patch) {
      setSystem((v) => (v ? { ...v, ...unmute(patch) } : v));
      sendSystemVolume("", patch);
    },
    hold(on) {
      held.current = Math.max(0, held.current + (on ? 1 : -1));
    },
  };
}

function speakerIcon(level: number, muted: boolean) {
  if (muted || level === 0) return SpeakerSimpleSlash;
  return level < 0.34 ? SpeakerNone : level < 0.67 ? SpeakerLow : SpeakerHigh;
}

/**
 * Volume bar in the style of the progress bar: grabbing makes it thicker and brighter.
 * Arrow keys ±5 %, Home and End. The wheel is deliberately NOT a volume control: the list scrolls under the pointer, and a
 * wheel over a row used to move that app's volume instead of the list (it stays `role=slider`, so the notch does not switch tools).
 */
export function LevelBar(props: { value: number; muted: boolean; label: string; onChange: (v: number) => void; onHold: (on: boolean) => void; className?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [grab, setGrab] = useState(false);
  const [hover, setHover] = useState(false);
  const level = props.muted ? 0 : props.value;
  const active = grab || hover;

  const at = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * 100) / 100;
  };
  const release = () => {
    if (!grab) return;
    setGrab(false);
    props.onHold(false);
  };
  // Held while grabbed, and let go if the slider goes mid-drag (its app's sound ending): a removed element hears no pointer event.
  useEffect(() => {
    if (!grab) return;
    holdOpen(true);
    return () => holdOpen(false);
  }, [grab]);

  return (
    <div
      ref={track}
      // Filled from the left in every language: the pointer math reads from the left.
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label={props.label}
      aria-valuenow={Math.round(level * 100)}
      aria-valuetext={`${Math.round(level * 100)} %`}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`relative flex h-4 cursor-pointer touch-none items-center rounded-full outline-none focus-visible:ring-1 focus-visible:ring-label-3 ${props.className ?? ""}`}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setGrab(true);
        props.onHold(true);
        props.onChange(at(e.clientX));
      }}
      onPointerMove={(e) => {
        if (!grab) return;
        const v = at(e.clientX);
        if (v !== level) props.onChange(v);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onKeyDown={(e) => {
        const to = sliderKey(e.key, level, 0.05, 0, 1);
        if (to === undefined) return;
        e.preventDefault();
        props.onChange(Math.round(to * 100) / 100);
      }}
    >
      <div className={`relative w-full overflow-hidden rounded-full bg-fill-2 transition-[height] duration-150 ease-out ${active ? "h-[9px]" : "h-[5px]"}`}>
        <div
          // Dragging: follow the cursor almost directly. Otherwise (other app, keyboard
          // volume keys) glide to the new level.
          className={`absolute inset-0 rounded-full transition-[transform,background-color] ${grab ? "duration-75 ease-linear" : "duration-300 ease-out"} ${active ? "bg-primary" : "bg-label-2"}`}
          style={{ transform: `translateX(${(level - 1) * 100}%)` }}
        />
      </div>
    </div>
  );
}

/** Icon that mutes on click; the program icon for apps, the speaker for the system. */
function MuteButton(props: { icon: string | null; level: number; muted: boolean; label: string; onToggle: () => void; size?: number }) {
  const size = props.size ?? 18;
  const Speaker = speakerIcon(props.level, props.muted);
  return (
    <button
      aria-label={props.muted ? t("Stummschaltung von {app} aufheben", { app: props.label }) : t("{app} stummschalten", { app: props.label })}
      title={props.label}
      onClick={props.onToggle}
      className="pressable relative flex size-7 shrink-0 items-center justify-center rounded-full"
    >
      {props.icon ? (
        <>
          <img
            src={props.icon}
            alt=""
            draggable={false}
            className={`rounded-[5px] transition-[opacity,filter] duration-150 ${props.muted ? "opacity-40 grayscale" : ""}`}
            style={{ width: size, height: size }}
          />
          <AnimatePresence>
            {props.muted && (
              <motion.span
                className="absolute -end-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full bg-notch text-red"
                initial={{ opacity: 0, transform: "scale(0.9)" }}
                animate={{ opacity: 1, transform: "scale(1)" }}
                exit={{ opacity: 0, transform: "scale(0.9)" }}
                transition={springs.snappy}
              >
                <SpeakerSimpleSlash size={9} weight="fill" />
              </motion.span>
            )}
          </AnimatePresence>
        </>
      ) : (
        <Speaker size={15} weight="fill" className={props.muted ? "text-red" : "text-label-2"} />
      )}
    </button>
  );
}

/** Arrow on the right: opens the full mixer. `header` puts it in the panel's header (top right) instead of the controls row. */
export function MixerToggle({ open, onToggle, header }: { open: boolean; onToggle: () => void; header?: boolean }) {
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      aria-label={t("Lautstärke pro App")}
      title={t("Lautstärke pro App")}
      className={`pressable pressable-fill flex size-7 items-center justify-center rounded-full transition-colors duration-150 ${
        open
          ? header
            ? "bg-secondary-container text-on-secondary-container"
            : "bg-fill-2 text-label"
          : "text-label-3 hover:text-label-2"
      }`}
    >
      {/* Open, the arrow points back up to the player it covers; closed it points down to the list. */}
      <motion.span className="flex" animate={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }} transition={springs.snappy}>
        <CaretDown size={13} weight="bold" />
      </motion.span>
    </button>
  );
}

type Item = { key: string; name: string; icon: string | null; playing: boolean; level: number; muted: boolean; set: (patch: { level?: number; muted?: boolean }) => void };

/**
 * Full list: the playing app on top, then the system, then every other app with sound.
 * When the playing app changes while the list is open, the rows slide to their new place.
 * `full`: the list IS the panel (#4), so it has no separator above it and starts at the top.
 */
export function MixerList({ data, full }: { data: MixerData; full?: boolean }) {
  const sys = data.system;
  const items: Item[] = data.apps.map((a) => ({
    key: a.id,
    name: a.name,
    icon: a.icon,
    playing: a.media,
    level: a.level,
    muted: a.muted,
    set: (patch) => data.setApp(a.id, patch),
  }));
  if (sys) items.push({ key: "system", name: t("System"), icon: null, playing: false, level: sys.level, muted: sys.muted, set: data.setSystem });
  const rank = (i: Item) => (i.playing ? 0 : i.key === "system" ? 1 : 2);
  // Stable sort: apps keep Windows' order among themselves.
  items.sort((a, b) => rank(a) - rank(b));

  return (
    <motion.div
      className="flex min-h-0 flex-1 flex-col"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { ...content.enter, delay: 0.06 } }}
      exit={{ opacity: 0, transition: content.exit }}
    >
      <div className={`mx-0.5 h-px shrink-0 bg-separator ${full ? "hidden" : "mt-2 mb-1.5"}`} />
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 [scrollbar-width:none]">
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((item, i) => (
            <motion.div key={item.key} layout="position" transition={springs.morph} exit={{ opacity: 0, transition: content.exit }}>
              <Row index={i} item={item} onHold={data.hold} />
            </motion.div>
          ))}
        </AnimatePresence>
        {data.ready && data.apps.length === 0 && <div className="py-2 text-center text-caption text-label-3">{t("Gerade spielt keine App Ton ab")}</div>}
      </div>
    </motion.div>
  );
}

/** One app: icon (mutes on click), name, bar, percent. Fades in staggered on first show. */
function Row({ index, item, onHold }: { index: number; item: Item; onHold: (on: boolean) => void }) {
  const shown = item.muted ? 0 : item.level;
  return (
    <motion.div
      className="flex items-center gap-2"
      style={{ height: MIXER_ROW }}
      initial={{ opacity: 0, transform: "translateY(4px)" }}
      animate={{ opacity: 1, transform: "translateY(0px)" }}
      transition={{ ...content.enter, delay: 0.08 + 0.04 * Math.min(index, 6) }}
    >
      <MuteButton icon={item.icon} level={item.level} muted={item.muted} label={item.name} onToggle={() => item.set({ muted: !item.muted })} />
      <span className={`w-32 shrink-0 truncate text-footnote transition-colors duration-200 ${item.playing ? "font-medium text-label" : "text-label-2"}`}>{item.name}</span>
      <LevelBar className="min-w-0 flex-1" value={item.level} muted={item.muted} label={item.name} onHold={onHold} onChange={(v) => item.set({ level: v })} />
      <span className="tabular w-8 shrink-0 text-end text-caption font-medium text-label-3">{Math.round(shown * 100)}</span>
    </motion.div>
  );
}
