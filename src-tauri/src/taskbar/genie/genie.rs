//! The Genie look: the window as `ROWS` horizontal strips of its live DWM thumbnail, each strip its own thumbnail with its own band
//! of the window (`rcSource`), placed along the curve of mesh.rs every composed frame. One popup holds them all, with no surface of
//! its own (`WS_EX_NOREDIRECTIONBITMAP`), so between the strips the screen shows through; layered, so it lets the pointer through.

use std::time::Instant;

use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Dwm::{
    DwmFlush, DwmQueryThumbnailSourceSize, DwmRegisterThumbnail, DwmUnregisterThumbnail, DwmUpdateThumbnailProperties, DWM_THUMBNAIL_PROPERTIES,
    DWM_TNP_OPACITY, DWM_TNP_RECTDESTINATION, DWM_TNP_RECTSOURCE, DWM_TNP_VISIBLE,
};
use windows::Win32::UI::WindowsAndMessaging::{
    DestroyWindow, ShowWindow, SW_HIDE, SW_SHOWNOACTIVATE, WINDOW_EX_STYLE, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP, WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST, WS_EX_TRANSPARENT,
};

use super::mesh::genie_rows;
use super::motion::{opacity, preset, spring, Kind};
use super::overlay::Play;
use super::scale::{popup, pump, LONGEST};

/// Strips per window: a curved edge steps by under 1/40 of the window's height.
pub(crate) const ROWS: usize = 40;

const POPUP_EX: WINDOW_EX_STYLE =
    WINDOW_EX_STYLE(WS_EX_LAYERED.0 | WS_EX_NOREDIRECTIONBITMAP.0 | WS_EX_TRANSPARENT.0 | WS_EX_TOPMOST.0 | WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0);

fn union(a: RECT, b: RECT) -> RECT {
    RECT { left: a.left.min(b.left), top: a.top.min(b.top), right: a.right.max(b.right), bottom: a.bottom.max(b.bottom) }
}

fn unregister(thumbs: &[isize]) {
    for &t in thumbs {
        let _ = unsafe { DwmUnregisterThumbnail(t) };
    }
}

/// Plays `p` as a Genie; Err gives `p` back, untouched, when the strips cannot be set up, for Scale to play instead.
pub(crate) fn animate(mut p: Play, cancelled: impl Fn() -> bool) -> Result<bool, Play> {
    let bound = union(p.from, p.to);
    let Some(hwnd) = popup(bound, POPUP_EX) else { return Err(p) };
    let mut thumbs = Vec::with_capacity(ROWS);
    for _ in 0..ROWS {
        match unsafe { DwmRegisterThumbnail(hwnd, HWND(p.source as _)) } {
            Ok(t) => thumbs.push(t),
            Err(_) => {
                unregister(&thumbs);
                let _ = unsafe { DestroyWindow(hwnd) };
                return Err(p);
            }
        }
    }
    let source = unsafe { DwmQueryThumbnailSourceSize(thumbs[0]) }.unwrap_or_default();
    let mut start_cb = p.start.take();
    let mut run_start = || {
        if let Some(f) = start_cb.take() {
            f();
        }
    };
    let (d, b) = preset(p.kind);
    let s = spring(d, b);
    let begin = Instant::now();
    let mut shown = false;
    let finished = loop {
        if cancelled() {
            break false;
        }
        let t = begin.elapsed();
        let done = s.settled(t.as_secs_f64());
        let progress = if done { 1.0 } else { s.at(t.as_secs_f64()) };
        // Always drawn as going into the button: a restore or an open is a minimize played backwards.
        let (window, button, q) = match p.kind {
            Kind::Minimize => (p.from, p.to, progress),
            _ => (p.to, p.from, 1.0 - progress),
        };
        let rows = genie_rows(window, button, q.clamp(0.0, 1.0), ROWS);
        let alpha = (opacity(p.kind, progress) * 255.0).round() as u8;
        for (i, (row, &thumb)) in rows.iter().zip(&thumbs).enumerate() {
            let band = |k: usize| (source.cy as i64 * k as i64 / ROWS as i64) as i32;
            let props = DWM_THUMBNAIL_PROPERTIES {
                dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_RECTSOURCE | DWM_TNP_OPACITY | DWM_TNP_VISIBLE,
                rcDestination: RECT { left: row.left - bound.left, top: row.top - bound.top, right: row.right - bound.left, bottom: row.bottom - bound.top },
                rcSource: RECT { left: 0, top: band(i), right: source.cx, bottom: band(i + 1) },
                opacity: alpha,
                fVisible: (row.right > row.left && row.bottom > row.top).into(),
                ..Default::default()
            };
            let _ = unsafe { DwmUpdateThumbnailProperties(thumb, &props) };
        }
        if !shown {
            let _ = unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
            shown = true;
        }
        pump();
        if done || t > LONGEST {
            break true;
        }
        let _ = unsafe { DwmFlush() };
        // After the first composed frame: the strips now cover the window.
        run_start();
    };
    run_start();
    unsafe {
        let _ = ShowWindow(hwnd, SW_HIDE);
    }
    unregister(&thumbs);
    let _ = unsafe { DestroyWindow(hwnd) };
    Ok(finished)
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindowRect};

    /// Live: a Genie of the window titled GENIE_TITLE (exact) into a button at the bottom middle and back; the window is not touched.
    #[test]
    #[ignore]
    fn a_window_genies_into_a_button_and_back() {
        unsafe {
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
        let title: Vec<u16> = std::env::var("GENIE_TITLE").unwrap().encode_utf16().chain([0]).collect();
        let hwnd: HWND = unsafe { FindWindowW(None, windows::core::PCWSTR(title.as_ptr())) }.unwrap();
        let mut window = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut window) }.unwrap();
        let mid = (window.left + window.right) / 2;
        let button = RECT { left: mid - 40, top: window.bottom - 110, right: mid + 40, bottom: window.bottom - 30 };
        for (kind, from, to) in [(Kind::Minimize, window, button), (Kind::Restore, button, window)] {
            let begin = Instant::now();
            let play = Play { source: hwnd.0 as isize, from, to, kind, start: None };
            assert!(matches!(animate(play, || false), Ok(true)), "{kind:?}");
            println!("{kind:?} took {:?}", begin.elapsed());
        }
    }
}
