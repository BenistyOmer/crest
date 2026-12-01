//! The Scale look: the window's live DWM thumbnail in a click-through popup that moves and shrinks from the window to its
//! button (or back), fading near the button, one step per composed frame (`DwmFlush`). The popup lives only for the animation,
//! on the animation's thread (overlay.rs), so no window of Crest's waits for messages between animations.

use std::sync::Once;
use std::time::{Duration, Instant};

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DwmFlush, DwmRegisterThumbnail, DwmUnregisterThumbnail, DwmUpdateThumbnailProperties, DWM_THUMBNAIL_PROPERTIES, DWM_TNP_RECTDESTINATION,
    DWM_TNP_VISIBLE,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, PeekMessageW, RegisterClassW, SetLayeredWindowAttributes, SetWindowDisplayAffinity,
    SetWindowPos, ShowWindow, TranslateMessage, HTTRANSPARENT, HWND_TOPMOST, LWA_ALPHA, MA_NOACTIVATE, MSG, PM_REMOVE, SWP_NOACTIVATE, SW_HIDE,
    SW_SHOWNOACTIVATE, WDA_EXCLUDEFROMCAPTURE, WINDOW_EX_STYLE, WM_ERASEBKGND, WM_MOUSEACTIVATE, WM_NCHITTEST, WNDCLASSW, WS_EX_LAYERED,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_POPUP,
};

use super::motion::{lerp_rect, opacity, preset, spring, Kind};
use super::overlay::Play;

/// Click-through and never activated, as preview.rs's popups; out of captures, so a recording never shows the copy.
const POPUP_EX: WINDOW_EX_STYLE = WINDOW_EX_STYLE(WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0 | WS_EX_TOPMOST.0 | WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0);
const CLASS: PCWSTR = w!("CrestGenie");
static REGISTER: Once = Once::new();
/// However the spring is set, an animation never runs longer.
pub(super) const LONGEST: Duration = Duration::from_millis(1500);

/// One frame: where the copy is, its alpha, and whether the spring is at rest.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Frame {
    pub rect: RECT,
    pub alpha: u8,
    pub done: bool,
}

/// The frame `t` seconds into a move from `from` to `to`, the last one exactly on `to` (so a restored window appears where its copy
/// ended); never an empty rect, which would hide the popup.
pub(crate) fn frame_at(from: RECT, to: RECT, kind: Kind, t: f64) -> Frame {
    let (d, b) = preset(kind);
    let s = spring(d, b);
    let done = s.settled(t);
    let p = if done { 1.0 } else { s.at(t) };
    let mut rect = lerp_rect(from, to, p);
    rect.right = rect.right.max(rect.left + 1);
    rect.bottom = rect.bottom.max(rect.top + 1);
    Frame { rect, alpha: (opacity(kind, p) * 255.0).round() as u8, done }
}

unsafe extern "system" fn proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
        WM_MOUSEACTIVATE => LRESULT(MA_NOACTIVATE as isize),
        WM_ERASEBKGND => LRESULT(1),
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

/// A popup of the animation at `at` with extended style `ex`, kept out of captures; None, with nothing left, when that fails.
pub(super) fn popup(at: RECT, ex: WINDOW_EX_STYLE) -> Option<HWND> {
    unsafe {
        let instance = GetModuleHandleW(None).ok()?;
        REGISTER.call_once(|| {
            let class = WNDCLASSW { lpfnWndProc: Some(proc), hInstance: instance.into(), lpszClassName: CLASS, ..Default::default() };
            RegisterClassW(&class);
        });
        let (w, h) = (at.right - at.left, at.bottom - at.top);
        let hwnd = CreateWindowExW(ex, CLASS, w!(""), WS_POPUP, at.left, at.top, w, h, None, None, Some(instance.into()), None).ok()?;
        // Where the copy cannot be kept out of captures, no copy at all.
        if SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA).is_err() || SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE).is_err() {
            let _ = DestroyWindow(hwnd);
            return None;
        }
        Some(hwnd)
    }
}

pub(super) fn pump() {
    let mut msg = MSG::default();
    while unsafe { PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE) }.as_bool() {
        unsafe {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}

/// Plays `p` with the window's live thumbnail; false when it could not start or `cancelled` said so before the end. Its `start`
/// runs in every case, at the latest when the animation ends, so a minimize waiting on it always happens.
pub(crate) fn animate(mut p: Play, cancelled: impl Fn() -> bool) -> bool {
    let mut start_cb = p.start.take();
    let mut run_start = || {
        if let Some(f) = start_cb.take() {
            f();
        }
    };
    let Some(hwnd) = popup(p.from, POPUP_EX) else {
        run_start();
        return false;
    };
    let Ok(thumb) = (unsafe { DwmRegisterThumbnail(hwnd, HWND(p.source as _)) }) else {
        let _ = unsafe { DestroyWindow(hwnd) };
        run_start();
        return false;
    };
    let start = Instant::now();
    let mut shown = false;
    let mut flushed = 0u32;
    let finished = loop {
        if cancelled() {
            break false;
        }
        let t = start.elapsed();
        let f = frame_at(p.from, p.to, p.kind, t.as_secs_f64());
        let (w, h) = (f.rect.right - f.rect.left, f.rect.bottom - f.rect.top);
        let props = DWM_THUMBNAIL_PROPERTIES {
            dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE,
            rcDestination: RECT { left: 0, top: 0, right: w, bottom: h },
            fVisible: true.into(),
            ..Default::default()
        };
        unsafe {
            let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), f.rect.left, f.rect.top, w, h, SWP_NOACTIVATE);
            let _ = DwmUpdateThumbnailProperties(thumb, &props);
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), f.alpha, LWA_ALPHA);
            if !shown {
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                shown = true;
            }
        }
        pump();
        if f.done || t > LONGEST {
            break true;
        }
        let _ = unsafe { DwmFlush() };
        flushed += 1;
        // After two composed frames the copy is on screen for sure (after one it could still be on its way): the window may go.
        if flushed == 2 {
            run_start();
        }
    };
    run_start();
    unsafe {
        let _ = ShowWindow(hwnd, SW_HIDE);
        let _ = DwmUnregisterThumbnail(thumb);
        let _ = DestroyWindow(hwnd);
    }
    finished
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }

    #[test]
    fn a_frame_starts_on_the_window_and_ends_on_the_button() {
        let (window, button) = (r(0, 0, 2000, 1400), r(900, 1720, 980, 1790));
        let first = frame_at(window, button, Kind::Minimize, 0.0);
        assert_eq!((first.rect, first.alpha, first.done), (window, 255, false));
        let last = frame_at(window, button, Kind::Minimize, 2.0);
        assert_eq!(last.rect, button);
        assert!(last.done);
        assert_eq!(last.alpha, 153); // 0.6 of 255
    }

    #[test]
    fn a_restore_grows_from_the_button_and_never_has_an_empty_rect() {
        let (window, button) = (r(0, 0, 2000, 1400), r(900, 1720, 980, 1790));
        for i in 0..100 {
            let f = frame_at(button, window, Kind::Restore, i as f64 / 100.0);
            assert!(f.rect.right > f.rect.left && f.rect.bottom > f.rect.top, "{i}");
        }
        let last = frame_at(button, window, Kind::Restore, 3.0);
        assert!(last.done);
        assert_eq!((last.rect, last.alpha), (window, 255));
    }
}
