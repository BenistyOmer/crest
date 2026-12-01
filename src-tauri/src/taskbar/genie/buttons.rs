//! Where each app's button is on the bars, as the bars' pages report it (`taskbar_buttons`), for the animation's end: in CSS px of
//! the page with the windows each button lists, turned into physical px at the moment it is asked for, so a bar that moved or
//! slid away since the report answers where it is now.

use std::sync::Mutex;

use serde::Deserialize;
use tauri::WebviewWindow;
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::UI::WindowsAndMessaging::{GetWindowRect, IsWindowVisible};

use super::super::bar;

/// One app button: the page's key for it (a pin or a group), the listed windows it stands for, its box in CSS px of the page.
#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct ButtonBox {
    pub key: String,
    #[serde(default)]
    pub ids: Vec<isize>,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// A cap at the trust boundary, above the most buttons a bar draws.
const MAX_BOXES: usize = 128;

/// One bar's report: its window, the page's scale (monitor scale times Text size) and its boxes.
struct Report {
    bar: isize,
    scale: f64,
    boxes: Vec<ButtonBox>,
}

static REPORTS: Mutex<Vec<(String, Report)>> = Mutex::new(Vec::new());

fn sanitize(mut boxes: Vec<ButtonBox>) -> Vec<ButtonBox> {
    boxes.retain(|b| [b.x, b.y, b.w, b.h].iter().all(|v| v.is_finite()) && b.w > 0.0 && b.h > 0.0);
    boxes.truncate(MAX_BOXES);
    boxes
}

/// A box of the page at `origin` (the bar window's top left, physical px) and `scale`.
fn to_physical(b: &ButtonBox, origin: (i32, i32), scale: f64) -> RECT {
    let p = |v: f64| (v * scale).round() as i32;
    RECT { left: origin.0 + p(b.x), top: origin.1 + p(b.y), right: origin.0 + p(b.x + b.w), bottom: origin.1 + p(b.y + b.h) }
}

fn pick(boxes: &[ButtonBox], hwnd: isize) -> Option<&ButtonBox> {
    boxes.iter().find(|b| b.ids.contains(&hwnd))
}

fn pick_key<'a>(boxes: &'a [ButtonBox], key: &str) -> Option<&'a ButtonBox> {
    boxes.iter().find(|b| b.key == key)
}

/// A bar's report counts unless the bar slid away (auto-hide): its page slides inside a window that stays. Pure.
fn usable(label: &str, slid: &[String]) -> bool {
    !slid.iter().any(|l| l == label)
}

/// Wholly on the monitor: a bar slid away or off its screen has no button to go to.
fn on_monitor(r: RECT, m: RECT) -> bool {
    r.left >= m.left && r.top >= m.top && r.right <= m.right && r.bottom <= m.bottom && r.right > r.left && r.bottom > r.top
}

/// The calling bar's app buttons, the whole set each time (`[]` when the animation is off). The bar only.
#[tauri::command]
pub fn taskbar_buttons(window: WebviewWindow, boxes: Vec<ButtonBox>) -> Result<(), String> {
    bar::from_bar(&window)?;
    let bar = window.hwnd().map_err(|_| "failed")?.0 as isize;
    let scale = window.scale_factor().map_err(|_| "failed")? * crate::text_scale::get();
    let label = window.label().to_owned();
    let boxes = sanitize(boxes);
    let mut reports = REPORTS.lock().unwrap_or_else(|e| e.into_inner());
    reports.retain(|(l, _)| *l != label);
    if !boxes.is_empty() {
        reports.push((label, Report { bar, scale, boxes }));
    }
    Ok(())
}

/// Where the button `find` picks is now on the bar of `monitor`: None when that bar has no report, is hidden, or the button is
/// not wholly on the monitor (slid away, scrolled out).
fn locate(monitor: isize, find: impl Fn(&[ButtonBox]) -> Option<&ButtonBox>) -> Option<RECT> {
    let slid = bar::slid_labels();
    let reports = REPORTS.lock().unwrap_or_else(|e| e.into_inner());
    reports.iter().filter(|(label, _)| usable(label, &slid)).find_map(|(_, r)| {
        let bar = HWND(r.bar as _);
        if !unsafe { IsWindowVisible(bar) }.as_bool() || unsafe { MonitorFromWindow(bar, MONITOR_DEFAULTTONEAREST) }.0 as isize != monitor {
            return None;
        }
        let b = find(&r.boxes)?;
        let mut w = RECT::default();
        unsafe { GetWindowRect(bar, &mut w) }.ok()?;
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        unsafe { GetMonitorInfoW(windows::Win32::Graphics::Gdi::HMONITOR(monitor as _), &mut info) }.as_bool().then_some(())?;
        Some(to_physical(b, (w.left, w.top), r.scale)).filter(|&rect| on_monitor(rect, info.rcMonitor))
    })
}

/// The button of listed window `hwnd` on the bar of the window's monitor.
pub(crate) fn button_for(hwnd: HWND) -> Option<RECT> {
    let monitor = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) }.0 as isize;
    locate(monitor, |boxes| pick(boxes, hwnd.0 as isize))
}

/// The button the page calls `key` (a pin being launched) on the bar of `monitor`.
pub(crate) fn button_of_key(key: &str, monitor: isize) -> Option<RECT> {
    locate(monitor, |boxes| pick_key(boxes, key))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn b(key: &str, ids: &[isize], x: f64) -> ButtonBox {
        ButtonBox { key: key.into(), ids: ids.to_vec(), x, y: 4.0, w: 40.0, h: 40.0 }
    }

    #[test]
    fn a_button_box_becomes_physical_pixels_on_its_monitor() {
        let r = to_physical(&b("chrome", &[], 100.0), (0, 1700), 2.0);
        assert_eq!((r.left, r.top, r.right, r.bottom), (200, 1708, 280, 1788));
    }

    #[test]
    fn a_window_finds_the_button_that_lists_it() {
        let boxes = [b("pin:edge", &[], 10.0), b("chrome", &[7, 9], 60.0), b("matlab", &[11], 110.0)];
        assert_eq!(pick(&boxes, 9).map(|b| b.key.as_str()), Some("chrome"));
        assert_eq!(pick(&boxes, 12), None);
        assert_eq!(pick_key(&boxes, "pin:edge").map(|b| b.x), Some(10.0));
    }

    #[test]
    fn a_button_off_its_monitor_does_not_count() {
        let monitor = RECT { left: 0, top: 0, right: 2880, bottom: 1800 };
        assert!(on_monitor(RECT { left: 200, top: 1708, right: 280, bottom: 1788 }, monitor));
        // The bar slid away below the edge.
        assert!(!on_monitor(RECT { left: 200, top: 1810, right: 280, bottom: 1890 }, monitor));
    }

    #[test]
    fn too_many_boxes_are_cut_at_the_cap() {
        let many: Vec<ButtonBox> = (0..200).map(|i| b("x", &[i], i as f64)).collect();
        assert_eq!(sanitize(many).len(), MAX_BOXES);
    }

    #[test]
    fn a_bar_slid_away_has_no_button() {
        let slid = vec!["taskbar-1".to_string()];
        assert!(usable("taskbar", &slid));
        assert!(!usable("taskbar-1", &slid));
    }
}
