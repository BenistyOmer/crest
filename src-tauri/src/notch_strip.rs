//! Keep room for the notch (#63, Windows only): with the option on, each monitor that keeps a strip has one on the notch's edge,
//! as deep as the closed notch reaches in, so maximized windows start beside it. An appbar takes the whole width of its edge, so the
//! strip runs across the monitor. The strips are appbars as the docked bars' are (taskbar/reserve.rs `Appbars`: the same
//! registration, burst guard and record), kept on a thread of their own, since they are wanted with Crest's bar off too.
//!
//! The page says which monitors keep one and how far the closed surface reaches in from the edge, in its CSS px (src/notch/room.ts);
//! here that becomes physical px at each monitor's DPI with the panel scale and Text size (`wants`). Windows puts the strip past the
//! appbars already on that edge (Windows' taskbar), and it ends where the notch ends (reserve.rs `edge_band`). Where Crest's own bar
//! reserves the same edge of a monitor (only the capsule floats on the bar's edge) the notch keeps no strip there: two appbars on
//! one edge stack in the order they registered and answer each other, and the bar's strip already keeps the windows off that edge.
//! The page reads its monitors with these strips given back (`with_own`), so the notch keeps hanging from the edge it had.
//!
//! An appbar never keeps a full-screen window off: games and F11 cover the strip, and ABN_FULLSCREENAPP is left alone. Turning the
//! option off and Crest's exit remove the strips. After a crash the space may stay taken until Explorer notices the appbar's window is
//! gone; Crest's next start removes what the record `notch-appbars` lists (explorer.rs `give_back_notch`), as do the bar's guard
//! (while it runs) and the uninstaller.

use std::cell::Cell;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
use std::sync::Mutex;

use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, KillTimer, PostMessageW, RegisterClassW, RegisterWindowMessageW, SetTimer,
    MSG, WM_APP, WM_CLOSE, WM_DISPLAYCHANGE, WM_SETTINGCHANGE, WM_TIMER, WNDCLASSW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
};

use crate::taskbar::reserve::{self, Appbars, Want, ASK, FORCE, RENEW};
use crate::taskbar::{bar, explorer};

/// The strips, on this module's thread; Windows' answers count from the monitor's edge.
static NOTCH: Appbars = Appbars::new(true, moved);
/// What the page asked for last (`wish`).
static WISH: Mutex<Wish> = Mutex::new(Wish { strips: Vec::new(), zoom: 1.0, top: true });
/// Crest is quitting: no strip is wanted any more (`shutdown`).
static STOPPED: AtomicBool = AtomicBool::new(false);
/// The thread's window, 0 until it exists.
static WINDOW: AtomicIsize = AtomicIsize::new(0);
static TASKBAR_CREATED: AtomicU32 = AtomicU32::new(0);
/// Posted with reserve.rs' flags as the wparam: the strips are brought in line (`reconcile`).
const REFRESH: u32 = WM_APP + 1;
/// What found explorer's lock taken is done again this often (`retry`).
const RETRY_TIMER: usize = 1;
const RETRY_MS: u32 = 50;

thread_local! {
    /// Flags still to reconcile while explorer's lock was taken.
    static PENDING: Cell<usize> = const { Cell::new(0) };
    /// What a run that ended without removing its strips left is removed, once, before any of this run's.
    static CLEANED: Cell<bool> = const { Cell::new(false) };
}

#[derive(Clone, PartialEq)]
struct Wish {
    /// Monitor name ("\\.\DISPLAY1") and how far the closed notch reaches in from its edge there, CSS px.
    strips: Vec<(String, f64)>,
    /// The panel scale.
    zoom: f64,
    /// The notch's edge is the top one, else the bottom.
    top: bool,
}

/// The page sent its display settings (display.rs `display_apply`): the monitors that keep a strip, how far the notch reaches in on
/// each (CSS px), the panel scale and the edge. Empty with the option off. Only a change reaches the thread.
pub(crate) fn wish(strips: Vec<(String, f64)>, zoom: f64, top: bool) {
    // Held to what a strip can be: a broken number keeps nothing, and no strip takes more than a few hundred px.
    let strips = strips.into_iter().filter(|(_, r)| r.is_finite() && *r > 0.0).map(|(m, r)| (m, r.min(1000.0))).collect();
    let new = Wish { strips, zoom, top };
    {
        let mut wish = WISH.lock().unwrap_or_else(|e| e.into_inner());
        if STOPPED.load(Ordering::SeqCst) || *wish == new {
            return;
        }
        *wish = new;
    }
    refresh();
}

/// Something the strips depend on changed (the Text size, Crest's bar's strips): the thread looks again. Any thread: it only posts.
pub(crate) fn refresh() {
    post(ASK);
}

fn moved() {
    post(ASK | FORCE);
}

fn post(flags: usize) {
    let window = WINDOW.load(Ordering::SeqCst);
    if window != 0 {
        let _ = unsafe { PostMessageW(Some(HWND(window as _)), REFRESH, WPARAM(flags), LPARAM(0)) };
    }
}

/// Starts the thread, at Crest's start: its first round removes what a crashed run left, whether the option is on or not.
pub(crate) fn start() {
    std::thread::spawn(|| unsafe { run() });
}

/// Crest quits: every strip goes, from the record, and none is registered again.
pub(crate) fn shutdown() {
    STOPPED.store(true, Ordering::SeqCst);
    WISH.lock().unwrap_or_else(|e| e.into_inner()).strips.clear();
    explorer::give_back_notch();
    NOTCH.clear();
}

/// A work area (physical px) with the notch's own strips given back, for the page (display.rs `display_monitors`).
pub(crate) fn with_own(work: RECT) -> RECT {
    give_back(work, &NOTCH.strips())
}

unsafe fn run() {
    unsafe {
        TASKBAR_CREATED.store(RegisterWindowMessageW(w!("TaskbarCreated")), Ordering::SeqCst);
        let Ok(instance) = GetModuleHandleW(None) else { return };
        let class = WNDCLASSW { lpfnWndProc: Some(wndproc), hInstance: instance.into(), lpszClassName: w!("CrestNotchStrip"), ..Default::default() };
        RegisterClassW(&class);
        // Top-level and hidden, for the broadcasts (TaskbarCreated, display and work area changes); never shown or activated.
        let style = WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
        let Ok(window) = CreateWindowExW(style, w!("CrestNotchStrip"), w!(""), WS_POPUP, 0, 0, 0, 0, None, None, Some(instance.into()), None)
        else {
            eprintln!("notch strip: window failed, no strip kept");
            return;
        };
        WINDOW.store(window.0 as isize, Ordering::SeqCst);
        post(ASK);
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            DispatchMessageW(&msg);
        }
    }
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        REFRESH => reappbar(hwnd, wparam.0),
        WM_TIMER if wparam.0 == RETRY_TIMER => {
            let _ = unsafe { KillTimer(Some(hwnd), RETRY_TIMER) };
            reappbar(hwnd, PENDING.take());
        }
        // A monitor came, went or changed its scale, an appbar moved the work area: posted, never run here, since a broadcast can come
        // while this thread waits inside an appbar call.
        WM_DISPLAYCHANGE | WM_SETTINGCHANGE => post(ASK),
        // A restarted Explorer knows no appbar: each kept one registers again.
        m if m != 0 && m == TASKBAR_CREATED.load(Ordering::SeqCst) => post(ASK | RENEW),
        // The thread's window stays while Crest runs.
        WM_CLOSE => {}
        _ => return unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
    LRESULT(0)
}

/// Brings the strips in line, or keeps `flags` for the timer while explorer's lock is taken: the thread never waits for it, as its
/// holder may be waiting on Explorer, which may be sending to this thread's windows.
fn reappbar(window: HWND, flags: usize) {
    if flags != 0 && !reconcile(flags) {
        PENDING.set(PENDING.get() | flags);
        let _ = unsafe { SetTimer(Some(window), RETRY_TIMER, RETRY_MS, None) };
    }
}

fn reconcile(flags: usize) -> bool {
    explorer::try_locked(|_| {
        let reachable = explorer::appbar_reachable();
        if reachable && !CLEANED.replace(true) {
            explorer::give_back_notch_locked();
        }
        let wish = WISH.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let bars = if bar::top() == wish.top { reserve::strips() } else { Vec::new() };
        let wanted = wants(&wish.strips, &monitors(), wish.zoom * crate::text_scale::get(), &bars);
        NOTCH.keep(explorer::notch_appbars_path().as_deref(), &wanted, wish.top, flags, reachable);
    })
    .is_some()
}

/// Every monitor's name, rect and DPI.
fn monitors() -> Vec<(String, RECT, u32)> {
    crate::capture::monitors()
        .into_iter()
        .map(|m| {
            let mut dpi = (96, 96);
            let _ = unsafe { GetDpiForMonitor(m.handle, MDT_EFFECTIVE_DPI, &mut dpi.0, &mut dpi.1) };
            (m.name, RECT { left: m.rect.x, top: m.rect.y, right: m.rect.right(), bottom: m.rect.bottom() }, dpi.0)
        })
        .collect()
}

/// The strips wanted: one per monitor of `wish` that is `present`, its reach (CSS px) times `zoom` (panel scale and Text size) at that
/// monitor's DPI, none where one of Crest's bars reserves the same edge (`bar_strips`, already on the notch's edge only).
pub(crate) fn wants(wish: &[(String, f64)], present: &[(String, RECT, u32)], zoom: f64, bar_strips: &[RECT]) -> Vec<Want> {
    wish.iter()
        .filter_map(|(name, reach)| {
            let &(_, monitor, dpi) = present.iter().find(|(n, ..)| n == name)?;
            let band = reserve::band_px(reach * zoom, dpi);
            let shared = bar_strips.iter().any(|s| s.left >= monitor.left && s.right <= monitor.right && s.top >= monitor.top && s.bottom <= monitor.bottom);
            (band > 0 && !shared).then(|| Want { key: name.clone(), monitor, band })
        })
        .collect()
}

/// `work` with every strip that borders it on its top or bottom edge given back.
pub(crate) fn give_back(mut work: RECT, strips: &[RECT]) -> RECT {
    for s in strips {
        if s.left >= work.right || s.right <= work.left {
            continue;
        }
        if s.bottom == work.top {
            work.top = s.top;
        } else if s.top == work.bottom {
            work.bottom = s.bottom;
        }
    }
    work
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn r(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }

    const PRIMARY: RECT = r(0, 0, 3840, 2160);
    const RIGHT: RECT = r(3840, 0, 5760, 1080);

    fn present() -> Vec<(String, RECT, u32)> {
        vec![(r"\\.\DISPLAY1".to_owned(), PRIMARY, 192), (r"\\.\DISPLAY2".to_owned(), RIGHT, 96)]
    }

    fn bands(wanted: &[Want]) -> Vec<(&str, i32)> {
        wanted.iter().map(|w| (w.key.as_str(), w.band)).collect()
    }

    #[test]
    fn each_monitor_keeps_the_notchs_reach_at_its_own_dpi() {
        let wish = vec![(r"\\.\DISPLAY1".to_owned(), 30.0), (r"\\.\DISPLAY2".to_owned(), 30.0)];
        let wanted = wants(&wish, &present(), 1.0, &[]);
        assert_eq!(bands(&wanted), vec![(r"\\.\DISPLAY1", 60), (r"\\.\DISPLAY2", 30)]); // 200 % and 100 %
        assert_eq!(wanted[1].monitor, RIGHT);
        // the panel scale and Text size grow the notch, and the strip with it
        assert_eq!(bands(&wants(&wish[..1], &present(), 1.25, &[])), vec![(r"\\.\DISPLAY1", 75)]);
    }

    #[test]
    fn a_monitor_not_present_or_a_notch_reaching_nowhere_keeps_nothing() {
        let wish = vec![(r"\\.\DISPLAY3".to_owned(), 30.0), (r"\\.\DISPLAY2".to_owned(), 0.2)];
        assert!(wants(&wish, &present(), 1.0, &[]).is_empty()); // unplugged; and 0.2 px rounds to nothing
    }

    #[test]
    fn where_crests_bar_reserves_the_same_edge_the_notch_keeps_no_strip_of_its_own() {
        let wish = vec![(r"\\.\DISPLAY1".to_owned(), 35.0), (r"\\.\DISPLAY2".to_owned(), 35.0)];
        let bar = r(3840, 0, 5760, 48); // the right monitor's bar on top
        assert_eq!(bands(&wants(&wish, &present(), 1.0, &[bar])), vec![(r"\\.\DISPLAY1", 70)]);
    }

    #[test]
    fn the_page_reads_the_work_area_with_the_notchs_own_strips_given_back() {
        let work = r(0, 60, 3840, 2064); // a 60 px strip on top, Windows' taskbar at the bottom
        assert_eq!(give_back(work, &[r(0, 0, 3840, 60)]), r(0, 0, 3840, 2064));
        assert_eq!(give_back(r(0, 0, 3840, 1980), &[r(0, 1980, 3840, 2064)]), r(0, 0, 3840, 2064)); // a bottom strip over the taskbar
        assert_eq!(give_back(work, &[r(3840, 0, 5760, 60)]), work); // another monitor's strip
        assert_eq!(give_back(work, &[r(0, 0, 3840, 48)]), work); // not touching the work area: Windows' taskbar under it
        assert_eq!(give_back(work, &[]), work);
    }
}
