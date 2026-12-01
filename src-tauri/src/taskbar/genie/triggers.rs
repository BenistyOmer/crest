//! When a window animates, and how its real window stays out of sight meanwhile (crest-design 2026-12-01, spike R1 to R3).
//!
//! - Minimize from the bar (`minimize`): the copy covers the window first, then Crest sends the minimize, then the copy goes into
//!   the button. Windows' own animation is off (sysanim.rs), so the window is gone at once under its copy.
//! - Minimize from the app or elsewhere (`EVENT_SYSTEM_MINIMIZESTART`): the window is already down; its copy (a minimized window
//!   keeps its last picture, R1) goes from where it was (`placed`) into the button.
//! - Restore from the bar (`restoring`) or from elsewhere (`EVENT_SYSTEM_MINIMIZEEND`): the window is made transparent (R2: layered,
//!   alpha 0), restored, and its copy grows from the button onto the window's real place, which then shows.
//! - Open from the bar (`expect_launch`, then the first new app window shown within 5 s): the same as a restore, once the window
//!   has drawn and holds its size (R3).
//!
//! Every hidden window is written to `window-hidden` (beside the taskbar's record) before it is hidden, shown again after its
//! animation or 1.5 s at the latest, and shown by `show_left` at the next start or by the guard if Crest ended meanwhile.
//! Two triggers within 150 ms are a batch (minimize all, Win+D): both are skipped. Nothing here waits on the taskbar thread.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{COLORREF, HWND, RECT};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
use windows::Win32::UI::WindowsAndMessaging::{
    GetLayeredWindowAttributes, GetWindowLongPtrW, GetWindowPlacement, GetWindowRect, IsIconic, IsWindow, SetLayeredWindowAttributes, SetWindowLongPtrW,
    EVENT_OBJECT_SHOW, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, GWL_EXSTYLE, GWL_STYLE, LAYERED_WINDOW_ATTRIBUTES_FLAGS, LWA_ALPHA,
    SM_CXPADDEDBORDER, SM_CXSIZEFRAME, WINDOWPLACEMENT, WPF_RESTORETOMAXIMIZED, WS_EX_LAYERED, WS_MINIMIZEBOX,
};

use super::motion::Kind;
use super::overlay::{self, Play};
use super::{buttons, current};
use crate::display;

/// What `decide` reads about a window and its moment.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Seen {
    pub look: bool,
    pub button: Option<RECT>,
    pub window: RECT,
    pub full_screen: bool,
    pub batch: bool,
    pub minimizable: bool,
    pub cloaked: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Reason {
    Off,
    Batch,
    FullScreen,
    Cloaked,
    ToTray,
    NoButton,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Decision {
    Play { from: RECT, to: RECT },
    Skip(Reason),
}

/// Whether and where a window animates. Pure.
pub(crate) fn decide(kind: Kind, s: &Seen) -> Decision {
    let skip = if !s.look {
        Some(Reason::Off)
    } else if s.batch {
        Some(Reason::Batch)
    } else if s.full_screen {
        Some(Reason::FullScreen)
    } else if s.cloaked {
        Some(Reason::Cloaked)
    } else if kind == Kind::Minimize && !s.minimizable {
        Some(Reason::ToTray)
    } else {
        None
    };
    match (skip, s.button) {
        (Some(reason), _) => Decision::Skip(reason),
        (None, None) => Decision::Skip(Reason::NoButton),
        (None, Some(button)) if kind == Kind::Minimize => Decision::Play { from: s.window, to: button },
        (None, Some(button)) => Decision::Play { from: button, to: s.window },
    }
}

const BATCH: Duration = Duration::from_millis(150);
static LAST: Mutex<Option<Instant>> = Mutex::new(None);

/// A trigger within `BATCH` of the one before. Pure.
fn batched(last: Option<Instant>, now: Instant) -> bool {
    last.is_some_and(|l| now.duration_since(l) < BATCH)
}

/// Marks this trigger's moment and says whether it is part of a batch, which also cancels the animation playing.
fn mark() -> bool {
    let now = Instant::now();
    let batch = batched(LAST.lock().unwrap_or_else(|e| e.into_inner()).replace(now), now);
    if batch {
        overlay::cancel();
    }
    batch
}

/// Where a minimized window was: its normal place (workspace coordinates, from the work area's top left), or, when it comes back
/// maximized, the work area with the frame's invisible `border` around it. Pure.
fn placed(normal: RECT, maximized: bool, work: RECT, monitor: RECT, border: i32) -> RECT {
    if maximized {
        RECT { left: work.left - border, top: work.top - border, right: work.right + border, bottom: work.bottom + border }
    } else {
        let (dx, dy) = (work.left - monitor.left, work.top - monitor.top);
        RECT { left: normal.left + dx, top: normal.top + dy, right: normal.right + dx, bottom: normal.bottom + dy }
    }
}

fn last_place(hwnd: HWND) -> Option<RECT> {
    let mut wp = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
    unsafe { GetWindowPlacement(hwnd, &mut wp) }.ok()?;
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    unsafe { GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), &mut info) }.as_bool().then_some(())?;
    let dpi = unsafe { GetDpiForWindow(hwnd) }.max(96);
    let border = unsafe { GetSystemMetricsForDpi(SM_CXSIZEFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi) };
    Some(placed(wp.rcNormalPosition, wp.flags.0 & WPF_RESTORETOMAXIMIZED.0 != 0, info.rcWork, info.rcMonitor, border))
}

fn rect_of(hwnd: HWND) -> Option<RECT> {
    let mut r = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut r) }.ok().map(|_| r)
}

fn seen(hwnd: HWND, window: RECT, button: Option<RECT>) -> Seen {
    let monitor = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
    Seen {
        look: current().is_some(),
        button,
        window,
        full_screen: display::fills(hwnd, monitor, false),
        batch: mark(),
        minimizable: unsafe { GetWindowLongPtrW(hwnd, GWL_STYLE) } as u32 & WS_MINIMIZEBOX.0 != 0,
        cloaked: super::super::tasks::cloaked(hwnd),
    }
}

/// Windows Crest itself just minimized or restored: their own events are not triggers again.
static OURS: Mutex<Vec<(isize, Instant)>> = Mutex::new(Vec::new());

fn ours(hwnd: HWND, take: bool) -> bool {
    let mut list = OURS.lock().unwrap_or_else(|e| e.into_inner());
    list.retain(|&(_, at)| at.elapsed() < Duration::from_millis(1500));
    let found = list.iter().position(|&(h, _)| h == hwnd.0 as isize);
    match (found, take) {
        (Some(i), true) => {
            list.remove(i);
            true
        }
        (Some(_), false) => true,
        (None, false) => {
            list.push((hwnd.0 as isize, Instant::now()));
            false
        }
        (None, true) => false,
    }
}

/// A minimize from the bar: true when Crest animates it and runs `then` (the minimize itself) once the copy covers the window;
/// false, `then` not run, when the caller minimizes as before.
pub(crate) fn minimize(hwnd: HWND, then: Box<dyn FnOnce() + Send>) -> bool {
    let Some(window) = rect_of(hwnd) else { return false };
    let Decision::Play { from, to } = decide(Kind::Minimize, &seen(hwnd, window, buttons::button_for(hwnd))) else { return false };
    ours(hwnd, false);
    overlay::play(Play { source: hwnd.0 as isize, from, to, kind: Kind::Minimize, start: Some(then) }, Box::new(|_| {}));
    true
}

/// A restore from the bar: `restore` brings the window back as before; when it animates, the window is out of sight until its copy
/// lands on it.
pub(crate) fn restoring(hwnd: HWND, restore: impl FnOnce() -> Result<(), String>) -> Result<(), String> {
    if !unsafe { IsIconic(hwnd) }.as_bool() {
        return restore();
    }
    let button = buttons::button_for(hwnd);
    if !matches!(decide(Kind::Restore, &seen(hwnd, RECT::default(), button)), Decision::Play { .. }) || !hide(hwnd) {
        return restore();
    }
    ours(hwnd, false);
    let done = restore();
    if done.is_err() {
        show(hwnd);
        return done;
    }
    grow(hwnd, button, Kind::Restore, Duration::ZERO);
    done
}

/// The pin a launch from the bar starts, with its button, for the first new app window that shows within 5 s.
static EXPECT: Mutex<Option<(RECT, Instant)>> = Mutex::new(None);

pub(crate) fn expect_launch(key: &str, monitor: isize) {
    if current().is_some() {
        if let Some(button) = buttons::button_of_key(key, monitor) {
            *EXPECT.lock().unwrap_or_else(|e| e.into_inner()) = Some((button, Instant::now()));
        }
    }
}

/// From the taskbar thread's WinEvents (mod.rs), for windows of other processes; never waits.
pub(crate) fn on_event(event: u32, hwnd: HWND, listable: impl FnOnce() -> bool) {
    if current().is_none() {
        return;
    }
    match event {
        EVENT_SYSTEM_MINIMIZESTART if !ours(hwnd, true) => {
            let (Some(window), button) = (last_place(hwnd), buttons::button_for(hwnd)) else { return };
            if let Decision::Play { from, to } = decide(Kind::Minimize, &seen(hwnd, window, button)) {
                overlay::play(Play { source: hwnd.0 as isize, from, to, kind: Kind::Minimize, start: None }, Box::new(|_| {}));
            }
        }
        EVENT_SYSTEM_MINIMIZEEND if !ours(hwnd, true) => {
            let button = buttons::button_for(hwnd);
            if matches!(decide(Kind::Restore, &seen(hwnd, RECT::default(), button)), Decision::Play { .. }) && hide(hwnd) {
                grow(hwnd, button, Kind::Restore, Duration::ZERO);
            }
        }
        EVENT_OBJECT_SHOW => {
            let expected = {
                let mut e = EXPECT.lock().unwrap_or_else(|e| e.into_inner());
                match *e {
                    Some((_, at)) if at.elapsed() > Duration::from_secs(5) => {
                        *e = None;
                        None
                    }
                    Some((button, _)) if listable() => e.take().map(|_| button),
                    _ => None,
                }
            };
            if let Some(button) = expected {
                if matches!(decide(Kind::Open, &seen(hwnd, RECT::default(), Some(button))), Decision::Play { .. }) && hide(hwnd) {
                    // R3: a new window draws after about 65 ms, and a Store app first shows a placeholder size.
                    grow(hwnd, Some(button), Kind::Open, Duration::from_millis(80));
                }
            }
        }
        _ => {}
    }
}

/// Off the calling thread: waits until the hidden window is up and holds its size (at most 1 s), then grows its copy from the
/// button onto it, and shows it.
fn grow(hwnd: HWND, button: Option<RECT>, kind: Kind, settle: Duration) {
    let (h, button) = (hwnd.0 as isize, button);
    std::thread::spawn(move || {
        let hwnd = HWND(h as _);
        let start = Instant::now();
        std::thread::sleep(settle);
        let mut last = None;
        let window = loop {
            let now = (!unsafe { IsIconic(hwnd) }.as_bool()).then(|| rect_of(hwnd)).flatten();
            if now.is_some() && now == last {
                break now;
            }
            if start.elapsed() > Duration::from_secs(1) {
                break None;
            }
            last = now;
            std::thread::sleep(Duration::from_millis(16));
        };
        match (window, button) {
            (Some(to), Some(from)) => overlay::play(Play { source: h, from, to, kind, start: None }, Box::new(move |_| show(HWND(h as _)))),
            _ => show(hwnd),
        }
    });
}

/// A window Crest made transparent: its extended style and, when it was layered already, its own alpha, to put back.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Hidden {
    pub hwnd: isize,
    pub ex: isize,
    pub alpha: Option<u8>,
}

fn format_hidden(list: &[Hidden]) -> String {
    list.iter().map(|h| format!("{} {} {}\n", h.hwnd, h.ex, h.alpha.map_or(-1, i32::from))).collect()
}

fn parse_hidden(text: &str) -> Vec<Hidden> {
    text.lines()
        .filter_map(|line| {
            let mut it = line.split_whitespace().map(str::parse::<i64>);
            let (hwnd, ex, alpha) = (it.next()?.ok()?, it.next()?.ok()?, it.next()?.ok()?);
            Some(Hidden { hwnd: hwnd as isize, ex: ex as isize, alpha: u8::try_from(alpha).ok() })
        })
        .collect()
}

static HIDDEN: Mutex<()> = Mutex::new(());

fn hidden_path() -> Option<PathBuf> {
    super::super::explorer::record_path().map(|p| p.with_file_name("window-hidden"))
}

fn read_hidden() -> Vec<Hidden> {
    hidden_path().and_then(|p| fs::read_to_string(p).ok()).map(|t| parse_hidden(&t)).unwrap_or_default()
}

fn write_hidden(list: &[Hidden]) -> bool {
    let Some(path) = hidden_path() else { return false };
    if list.is_empty() {
        let _ = fs::remove_file(path);
        true
    } else {
        fs::write(path, format_hidden(list)).is_ok()
    }
}

/// Makes the window transparent, recorded first; false (nothing changed) when it cannot be put back for sure: a window drawn
/// with per-pixel alpha (layered without an alpha of its own) is left alone. A watchdog shows it after 1.5 s whatever happens.
fn hide(hwnd: HWND) -> bool {
    let _lock = HIDDEN.lock().unwrap_or_else(|e| e.into_inner());
    let ex = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) };
    let alpha = if ex & WS_EX_LAYERED.0 as isize != 0 {
        let (mut a, mut flags) = (0u8, LAYERED_WINDOW_ATTRIBUTES_FLAGS(0));
        if unsafe { GetLayeredWindowAttributes(hwnd, None, Some(&mut a), Some(&mut flags)) }.is_err() || flags.0 & LWA_ALPHA.0 == 0 {
            return false;
        }
        Some(a)
    } else {
        None
    };
    let mut list = read_hidden();
    if list.iter().any(|h| h.hwnd == hwnd.0 as isize) {
        return false;
    }
    list.push(Hidden { hwnd: hwnd.0 as isize, ex, alpha });
    if !write_hidden(&list) {
        return false;
    }
    unsafe {
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED.0 as isize);
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 0, LWA_ALPHA);
    }
    let h = hwnd.0 as isize;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(1500));
        show(HWND(h as _));
    });
    true
}

fn put_back(h: &Hidden) {
    let hwnd = HWND(h.hwnd as _);
    if !unsafe { IsWindow(Some(hwnd)) }.as_bool() {
        return;
    }
    unsafe {
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), h.alpha.unwrap_or(255), LWA_ALPHA);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, h.ex);
    }
}

/// Shows a window `hide` made transparent, as it was; nothing for one it did not.
fn show(hwnd: HWND) {
    let _lock = HIDDEN.lock().unwrap_or_else(|e| e.into_inner());
    let mut list = read_hidden();
    let Some(i) = list.iter().position(|h| h.hwnd == hwnd.0 as isize) else { return };
    put_back(&list.remove(i));
    write_hidden(&list);
}

/// At the start and from the guard: every window an earlier run left transparent, shown again.
pub(crate) fn show_left() {
    let _lock = HIDDEN.lock().unwrap_or_else(|e| e.into_inner());
    read_hidden().iter().for_each(put_back);
    write_hidden(&[]);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    fn r(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }

    fn seen() -> Seen {
        Seen { look: true, button: Some(r(900, 1720, 980, 1790)), window: r(0, 0, 2000, 1400), full_screen: false, batch: false, minimizable: true, cloaked: false }
    }

    #[test]
    fn a_window_on_a_monitor_without_a_visible_button_is_skipped() {
        assert_eq!(decide(Kind::Minimize, &Seen { button: None, ..seen() }), Decision::Skip(Reason::NoButton));
        assert_eq!(decide(Kind::Minimize, &Seen { look: false, ..seen() }), Decision::Skip(Reason::Off));
    }

    #[test]
    fn a_full_screen_window_is_skipped() {
        assert_eq!(decide(Kind::Restore, &Seen { full_screen: true, ..seen() }), Decision::Skip(Reason::FullScreen));
        assert_eq!(decide(Kind::Open, &Seen { cloaked: true, ..seen() }), Decision::Skip(Reason::Cloaked));
    }

    #[test]
    fn a_second_trigger_within_150_ms_skips_both() {
        let now = Instant::now();
        assert!(!batched(None, now));
        assert!(batched(Some(now - Duration::from_millis(100)), now));
        assert!(!batched(Some(now - Duration::from_millis(400)), now));
        assert_eq!(decide(Kind::Minimize, &Seen { batch: true, ..seen() }), Decision::Skip(Reason::Batch));
    }

    #[test]
    fn a_window_that_minimizes_to_the_tray_is_skipped() {
        assert_eq!(decide(Kind::Minimize, &Seen { minimizable: false, ..seen() }), Decision::Skip(Reason::ToTray));
        // Restoring one that has no minimize box still animates.
        assert!(matches!(decide(Kind::Restore, &Seen { minimizable: false, ..seen() }), Decision::Play { .. }));
    }

    #[test]
    fn minimize_goes_to_the_button_and_restore_comes_from_it() {
        let s = seen();
        assert_eq!(decide(Kind::Minimize, &s), Decision::Play { from: s.window, to: s.button.unwrap() });
        assert_eq!(decide(Kind::Restore, &s), Decision::Play { from: s.button.unwrap(), to: s.window });
        assert_eq!(decide(Kind::Open, &s), Decision::Play { from: s.button.unwrap(), to: s.window });
    }

    #[test]
    fn a_minimized_window_was_where_its_placement_says() {
        let monitor = r(0, 0, 2880, 1800);
        // Normal: the placement is in workspace coordinates, from the work area's top left (a bar reserving the top 80 px).
        let work = r(0, 80, 2880, 1800);
        assert_eq!(placed(r(100, 100, 1100, 900), false, work, monitor, 14), r(100, 180, 1100, 980));
        // Maximized: the work area, with the frame's invisible border around it.
        assert_eq!(placed(r(100, 100, 1100, 900), true, work, monitor, 14), r(-14, 66, 2894, 1814));
    }

    #[test]
    fn the_hidden_record_round_trips() {
        let list = vec![Hidden { hwnd: 0x1a2b, ex: 0x100, alpha: None }, Hidden { hwnd: 77, ex: 0x80100, alpha: Some(200) }];
        assert_eq!(parse_hidden(&format_hidden(&list)), list);
        assert_eq!(parse_hidden("garbage\n12 x 3\n"), vec![]);
    }
}
